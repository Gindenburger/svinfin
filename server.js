// server.js — версия с PostgreSQL
// - Express + PostgreSQL (pg)
// - Регистрация / логин (bcrypt + JWT)
// - Множество займов на пользователя (таблица loans)
// - Долг = сумма total по активным займам

require('dotenv').config()

const PORT = process.env.PORT || 3000
const SECRET = process.env.JWT_SECRET || 'supersecret'
const DATABASE_URL = process.env.DATABASE_URL

const express = require('express')
const bodyParser = require('body-parser')
const cors = require('cors')
const path = require('path')
const bcrypt = require('bcryptjs')
const jwt = require('jsonwebtoken')
const { Pool } = require('pg')

// ===== PostgreSQL pool =====
const pool = new Pool({
	connectionString: DATABASE_URL,
})

// Простой тест соединения (один раз при старте)
pool
	.connect()
	.then(client => {
		return client
			.query('SELECT 1')
			.then(() => {
				console.log('Connected to PostgreSQL')
				client.release()
			})
			.catch(err => {
				client.release()
				console.error('PostgreSQL test query error:', err.message)
			})
	})
	.catch(err => {
		console.error('PostgreSQL connection error:', err.message)
	})

const app = express()
app.use(cors())
app.use(bodyParser.json())

// Статика (фронтенд)
app.use(express.static(path.join(__dirname, 'public')))

// ====== ВСПОМОГАТЕЛЬНЫЕ ФУНКЦИИ РАБОТЫ С БД ======

async function findUserByLogin(login) {
	const { rows } = await pool.query('SELECT * FROM users WHERE login = $1', [
		login,
	])
	return rows[0]
}

async function getUserById(id) {
	const { rows } = await pool.query('SELECT * FROM users WHERE id = $1', [id])
	return rows[0]
}

async function createUser(login, passwordHash) {
	const { rows } = await pool.query(
		'INSERT INTO users (login, password_hash) VALUES ($1, $2) RETURNING *',
		[login, passwordHash]
	)
	return rows[0]
}

async function getLoansByUserId(userId) {
	const { rows } = await pool.query(
		'SELECT * FROM loans WHERE user_id = $1 ORDER BY created_at DESC',
		[userId]
	)
	return rows
}

function calcDebt(loans) {
	return loans
		.filter(l => l.status === 'active')
		.reduce((sum, l) => sum + Number(l.total || 0), 0)
}

async function createLoan(userId, amount, days, rateDaily) {
	const principal = Math.round(Number(amount))
	const d = Math.round(Number(days))
	const fee = Math.round(principal * rateDaily * d)
	const total = principal + fee

	const { rows } = await pool.query(
		`INSERT INTO loans (user_id, amount, days, rate_daily, fee, total, status)
     VALUES ($1,$2,$3,$4,$5,$6,'active')
     RETURNING *`,
		[userId, principal, d, rateDaily, fee, total]
	)
	const loan = rows[0]
	const loans = await getLoansByUserId(userId)
	const debt = calcDebt(loans)

	return { loan, loans, debt }
}

async function repayLoans(userId, loanId) {
	if (loanId) {
		await pool.query(
			`UPDATE loans
       SET status = 'repaid', repaid_at = NOW()
       WHERE id = $1 AND user_id = $2 AND status = 'active'`,
			[loanId, userId]
		)
	} else {
		await pool.query(
			`UPDATE loans
       SET status = 'repaid', repaid_at = NOW()
       WHERE user_id = $1 AND status = 'active'`,
			[userId]
		)
	}

	const loans = await getLoansByUserId(userId)
	const debt = calcDebt(loans)

	return { loans, debt }
}

// ====== АВТОРИЗАЦИЯ (JWT) ======

function getTokenFromHeader(req) {
	const raw = req.headers.authorization || ''
	return raw.startsWith('Bearer ') ? raw.slice(7) : raw
}

async function getUserFromReq(req) {
	const token = getTokenFromHeader(req)
	if (!token) throw new Error('NO_TOKEN')

	let payload
	try {
		payload = jwt.verify(token, SECRET)
	} catch {
		throw new Error('BAD_TOKEN')
	}

	const user = await getUserById(payload.id)
	if (!user) throw new Error('NO_USER')

	return user
}

// ====== ROUTES: AUTH ======

// Регистрация
app.post('/api/register', async (req, res) => {
	try {
		const { login, password } = req.body || {}
		if (!login || !password) {
			return res.json({ error: 'Заполните логин и пароль' })
		}

		const existing = await findUserByLogin(login)
		if (existing) {
			return res.json({ error: 'Логин уже существует' })
		}

		const hash = bcrypt.hashSync(password, 10)
		await createUser(login, hash)

		res.json({ success: true })
	} catch (e) {
		console.error('REGISTER error:', e)
		res.json({ error: 'Ошибка сервера' })
	}
})

// Логин
app.post('/api/login', async (req, res) => {
	try {
		const { login, password } = req.body || {}
		if (!login || !password) {
			return res.json({ error: 'Заполните логин и пароль' })
		}

		const user = await findUserByLogin(login)
		if (!user) return res.json({ error: 'Неверный логин' })

		const ok = bcrypt.compareSync(password, user.password_hash)
		if (!ok) return res.json({ error: 'Неверный пароль' })

		const token = jwt.sign({ id: user.id, login: user.login }, SECRET)

		res.json({ token })
	} catch (e) {
		console.error('LOGIN error:', e)
		res.json({ error: 'Ошибка сервера' })
	}
})

// ====== PROFILE ======
app.get('/api/profile', async (req, res) => {
	try {
		const user = await getUserFromReq(req)
		const loans = await getLoansByUserId(user.id)
		const debt = calcDebt(loans)

		res.json({
			login: user.login,
			debt,
			loans,
		})
	} catch (e) {
		console.error('PROFILE error:', e.message)
		res.json({ error: 'Не авторизован' })
	}
})

// ====== LOANS ======

// Оформление нового займа
app.post('/api/loan/apply', async (req, res) => {
	try {
		const user = await getUserFromReq(req)
		const { amount, days, agreed } = req.body || {}

		if (!agreed) {
			return res.json({ error: 'Нужно согласиться с условиями' })
		}

		const A = Number(amount)
		const D = Number(days)

		if (!Number.isFinite(A) || A < 1000 || A > 50000) {
			return res.json({ error: 'Сумма должна быть 1000–50000' })
		}
		if (!Number.isFinite(D) || D < 1 || D > 30) {
			return res.json({ error: 'Срок должен быть 1–30 дней' })
		}

		const DAILY_RATE = 0.008 // 0.8% в день, как на лендинге

		const { loan, loans, debt } = await createLoan(user.id, A, D, DAILY_RATE)

		res.json({ success: true, loan, loans, debt })
	} catch (e) {
		console.error('APPLY error:', e.message)
		res.json({ error: 'Не авторизован' })
	}
})

// Погашение займа (конкретного или всех)
app.post('/api/loan/repay', async (req, res) => {
	try {
		const user = await getUserFromReq(req)
		const { loanId } = req.body || {}

		const { loans, debt } = await repayLoans(user.id, loanId)

		res.json({ success: true, loans, debt })
	} catch (e) {
		console.error('REPAY error:', e.message)
		res.json({ error: 'Не авторизован' })
	}
})

// ===== START SERVER =====
app.listen(PORT, () => {
	console.log(`Server running on port ${PORT}`)
})
