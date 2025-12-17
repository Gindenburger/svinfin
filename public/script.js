// public/script.js
// SvinFin frontend auth/profile logic
// - Token persists across pages (sessionStorage + localStorage)
// - Login/Register
// - Profile loading (debt + list of active loans)
// - Repay modal: repay ONE loan (by id) or ALL loans (if no id)
// NOTE: profile.html should include elements:
//  #username, #debt, #loansList (optional), and repay modal: #repayModal #repayText #repayBar

const API = '/api'

// ===== TOKEN (persist across pages) =====
function getToken() {
	return sessionStorage.getItem('token') || localStorage.getItem('token')
}
function setToken(t) {
	sessionStorage.setItem('token', t)
	localStorage.setItem('token', t)
}
function clearToken() {
	sessionStorage.removeItem('token')
	localStorage.removeItem('token')
}

// If already logged in, skip login page
if (location.pathname.includes('login') && getToken()) {
	location.href = 'profile.html'
}

// ===== REGISTER =====
async function register() {
	const login = document.getElementById('login')?.value?.trim()
	const password = document.getElementById('password')?.value

	const msg = document.getElementById('msg')
	if (msg) msg.textContent = ''

	try {
		const res = await fetch(`${API}/register`, {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ login, password }),
		})
		const data = await res.json()

		if (msg)
			msg.textContent = data.error || 'Аккаунт создан! Теперь нажмите «Войти»'
	} catch {
		if (msg) msg.textContent = 'Ошибка сети. Проверьте сервер.'
	}
}

// ===== LOGIN =====
async function loginUser() {
	const login = document.getElementById('login')?.value?.trim()
	const password = document.getElementById('password')?.value

	const msg = document.getElementById('msg')
	if (msg) msg.textContent = ''

	try {
		const res = await fetch(`${API}/login`, {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ login, password }),
		})
		const data = await res.json()

		if (data.token) {
			setToken(data.token)
			location.href = 'profile.html'
		} else {
			if (msg) msg.textContent = data.error || 'Ошибка входа'
		}
	} catch {
		if (msg) msg.textContent = 'Ошибка сети. Проверьте сервер.'
	}
}

// ===== PROFILE =====
async function loadProfile() {
	const token = getToken()
	if (!token) {
		location.href = 'login.html'
		return
	}

	try {
		const res = await fetch(`${API}/profile`, {
			headers: { Authorization: token },
		})
		const data = await res.json()

		if (data.error) {
			clearToken()
			location.href = 'login.html'
			return
		}

		// Top info
		const usernameEl = document.getElementById('username')
		const debtEl = document.getElementById('debt')

		if (usernameEl) usernameEl.textContent = 'Здравствуйте, ' + data.login
		if (debtEl)
			debtEl.textContent = Number(data.debt || 0).toLocaleString('ru-RU')

		// Loans list (active)
		const loansList = document.getElementById('loansList')
		if (loansList) {
			const loans = Array.isArray(data.loans) ? data.loans : []
			const active = loans.filter(l => l.status === 'active')

			if (active.length === 0) {
				loansList.innerHTML = `
          <div class="loan-item">
            <div class="loan-item__top">
              <b>Активных займов нет</b>
              <span class="loan-pill">—</span>
            </div>
          </div>
        `
			} else {
				loansList.innerHTML = active
					.map(l => {
						const created = l.createdAt
							? new Date(l.createdAt).toLocaleString('ru-RU')
							: '—'
						return `
            <div class="loan-item">
              <div class="loan-item__top">
                <b>Займ #${escapeHtml(l.id)}</b>
                <span class="loan-pill loan-pill--active">Активен</span>
              </div>

              <div class="loan-grid">
                <div><span>Сумма</span><b>${Number(
									l.amount || 0
								).toLocaleString('ru-RU')} ₽</b></div>
                <div><span>Срок</span><b>${Number(l.days || 0)} дней</b></div>
                <div><span>Начисления</span><b>${Number(
									l.fee || 0
								).toLocaleString('ru-RU')} ₽</b></div>
                <div><span>Итого</span><b>${Number(l.total || 0).toLocaleString(
									'ru-RU'
								)} ₽</b></div>
              </div>

              <div class="loan-item__top">
                <span class="loan-pill">Создан: ${escapeHtml(created)}</span>
              </div>

              <div class="loan-actions">
                <button class="btn btn--primary btn--wide" type="button" onclick="openRepay('${escapeAttr(
									l.id
								)}')">
                  Погасить этот займ
                </button>
              </div>
            </div>
          `
					})
					.join('')
			}
		}
	} catch {
		// if server down / network error
		clearToken()
		location.href = 'login.html'
	}
}

// Auto-load profile on profile page
if (location.pathname.includes('profile')) {
	loadProfile()
}

// ===== LOGOUT =====
function logout() {
	clearToken()
	location.href = 'login.html'
}

// ===== REPAY MODAL =====
function openRepay(loanId = null) {
	const modal = document.getElementById('repayModal')
	const text = document.getElementById('repayText')
	const bar = document.getElementById('repayBar')

	if (!modal || !text || !bar) return

	modal.hidden = false
	bar.style.width = '0%'
	text.textContent = loanId
		? 'Подготовка погашения выбранного займа…'
		: 'Подготовка погашения всех займов…'

	setTimeout(() => {
		bar.style.width = '45%'
		text.textContent = 'Связь с платежным шлюзом…'
	}, 450)

	setTimeout(() => {
		bar.style.width = '75%'
		text.textContent = 'Проведение операции…'
	}, 900)

	setTimeout(async () => {
		const token = getToken()
		if (!token) {
			text.textContent = 'Сессия истекла. Войдите снова.'
			bar.style.width = '100%'
			return
		}

		try {
			const res = await fetch(`${API}/loan/repay`, {
				method: 'POST',
				headers: { 'Content-Type': 'application/json', Authorization: token },
				body: JSON.stringify({ loanId }),
			})

			const data = await res.json()

			if (data.success) {
				bar.style.width = '100%'
				text.textContent = 'Готово! Погашение выполнено ✅'
				setTimeout(() => loadProfile(), 200)
			} else {
				bar.style.width = '100%'
				text.textContent = data.error || 'Ошибка погашения'
			}
		} catch {
			bar.style.width = '100%'
			text.textContent = 'Ошибка сети. Проверьте сервер.'
		}
	}, 1400)
}

function closeRepay() {
	const modal = document.getElementById('repayModal')
	if (modal) modal.hidden = true
}

// ===== small helpers (prevent injection) =====
function escapeHtml(str) {
	return String(str ?? '')
		.replaceAll('&', '&amp;')
		.replaceAll('<', '&lt;')
		.replaceAll('>', '&gt;')
		.replaceAll('"', '&quot;')
		.replaceAll("'", '&#039;')
}
function escapeAttr(str) {
	// for putting into onclick="...('HERE')"
	return String(str ?? '')
		.replaceAll('\\', '\\\\')
		.replaceAll("'", "\\'")
		.replaceAll('\n', '')
		.replaceAll('\r', '')
}
