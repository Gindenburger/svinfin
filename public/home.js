;(() => {
	const $ = (s, root = document) => root.querySelector(s)
	const $$ = (s, root = document) => Array.from(root.querySelectorAll(s))

	// token helpers (как в script.js)
	const getToken = () =>
		sessionStorage.getItem('token') || localStorage.getItem('token')
	const clearToken = () => {
		sessionStorage.removeItem('token')
		localStorage.removeItem('token')
	}

	// Year
	const yearEl = $('#year')
	if (yearEl) yearEl.textContent = new Date().getFullYear()

	// Burger
	const burger = $('.burger')
	const mobile = $('#mobileMenu')
	if (burger && mobile) {
		burger.addEventListener('click', () => {
			const expanded = burger.getAttribute('aria-expanded') === 'true'
			burger.setAttribute('aria-expanded', String(!expanded))
			mobile.hidden = expanded
		})
	}

	// Smooth scroll
	$$('.nav__link, .mobile__link').forEach(a => {
		a.addEventListener('click', e => {
			const href = a.getAttribute('href')
			if (!href?.startsWith('#')) return
			const el = document.querySelector(href)
			if (!el) return
			e.preventDefault()
			el.scrollIntoView({ behavior: 'smooth', block: 'start' })
			if (mobile && burger && !mobile.hidden) {
				mobile.hidden = true
				burger.setAttribute('aria-expanded', 'false')
			}
		})
	})

	// Reveal
	const revealEls = $$('[data-reveal]')
	const io = new IntersectionObserver(
		entries => {
			entries.forEach(en => {
				if (!en.isIntersecting) return
				const el = en.target
				const delay = Number(el.getAttribute('data-reveal-delay') || 0)
				setTimeout(() => el.classList.add('is-revealed'), delay)
				io.unobserve(el)
			})
		},
		{ threshold: 0.12 }
	)
	revealEls.forEach(el => io.observe(el))

	// Counters
	const counters = $$('[data-count]')
	let started = false
	const statsSection = $('.stats')

	function animateCounter(el, to, duration = 900) {
		const start = performance.now()
		const step = t => {
			const p = Math.min((t - start) / duration, 1)
			const eased = 1 - Math.pow(1 - p, 3)
			el.textContent = Math.round(to * eased).toLocaleString('ru-RU')
			if (p < 1) requestAnimationFrame(step)
		}
		requestAnimationFrame(step)
	}

	if (statsSection) {
		const io2 = new IntersectionObserver(
			entries => {
				if (started) return
				if (entries.some(e => e.isIntersecting)) {
					started = true
					counters.forEach(el =>
						animateCounter(el, Number(el.dataset.count || 0))
					)
					io2.disconnect()
				}
			},
			{ threshold: 0.25 }
		)
		io2.observe(statsSection)
	}

	// ====== Auth UI on main (показываем “Кабинет/Выйти”) ======
	function renderAuthActions() {
		const token = getToken()
		const blocks = $$('.topbar__actions, .mobile__actions')

		blocks.forEach(el => {
			if (!el) return
			el.innerHTML = ''
			if (token) {
				const a = document.createElement('a')
				a.className = 'btn btn--ghost'
				a.href = 'profile.html'
				a.textContent = 'Кабинет'

				const b = document.createElement('button')
				b.className = 'btn btn--primary'
				b.type = 'button'
				b.textContent = 'Выйти'
				b.addEventListener('click', () => {
					clearToken()
					location.reload()
				})

				el.appendChild(a)
				el.appendChild(b)
			} else {
				const a = document.createElement('a')
				a.className = 'btn btn--ghost'
				a.href = 'login.html'
				a.textContent = 'Вход'

				const b = document.createElement('a')
				b.className = 'btn btn--primary'
				b.href = 'login.html'
				b.textContent = 'Регистрация'

				el.appendChild(a)
				el.appendChild(b)
			}
		})
	}
	renderAuthActions()

	// ====== Mock debt ======
	const mockDebt = $('#mockDebt')
	const mockChip = $('#mockChip')
	const mockStatus = $('#mockStatus')

	async function refreshMockFromProfile() {
		const token = getToken()
		if (!token) {
			if (mockDebt) mockDebt.textContent = '0'
			if (mockChip) mockChip.textContent = 'Войдите, чтобы увидеть долг'
			if (mockStatus) mockStatus.textContent = 'Гость'
			return
		}

		try {
			const res = await fetch('/api/profile', {
				headers: { Authorization: token },
			})
			const data = await res.json()
			if (data?.error) throw new Error('unauth')

			if (mockDebt)
				mockDebt.textContent = Number(data.debt || 0).toLocaleString('ru-RU')
			if (mockChip) mockChip.textContent = 'Обновлено только что'
			if (mockStatus) mockStatus.textContent = 'Авторизован'
		} catch {
			// если токен плохой — чистим и обновляем UI
			clearToken()
			renderAuthActions()
			if (mockDebt) mockDebt.textContent = '0'
			if (mockChip) mockChip.textContent = 'Войдите, чтобы увидеть долг'
			if (mockStatus) mockStatus.textContent = 'Гость'
		}
	}
	refreshMockFromProfile()

	// Calculator
	const amount = $('#amount')
	const amountRange = $('#amountRange')
	const days = $('#days')
	const daysRange = $('#daysRange')

	const resPrincipal = $('#resPrincipal')
	const resFee = $('#resFee')
	const resTotal = $('#resTotal')
	const rateEl = $('#rate')

	const DAILY_RATE = 0.008

	const clamp = (n, a, b) => Math.min(Math.max(n, a), b)
	const fmt = n => Math.round(n).toLocaleString('ru-RU')

	function calc() {
		if (!amount || !days) return

		// исходные значения из полей
		const principal = clamp(Number(amount.value || 0), 1000, 50000)
		const d = clamp(Number(days.value || 0), 1, 30)
		const fee = principal * DAILY_RATE * d
		const total = principal + fee

		// ===== ОБНОВЛЯЕМ МИНИ-КАРТОЧКИ В HERO =====
		const mockTerm = document.getElementById('mockTerm')
		const mockRateMini = document.getElementById('mockRateMini')
		const mockPay = document.getElementById('mockPay')

		// Срок
		if (mockTerm) {
			mockTerm.textContent = d + ' дней'
		}

		// Ставка
		if (mockRateMini) {
			mockRateMini.textContent = (DAILY_RATE * 100).toFixed(1) + '% / день'
		}

		// Платёж — просто total / d (демо)
		if (mockPay) {
			const pay = total / d
			mockPay.textContent = Math.round(pay).toLocaleString('ru-RU') + ' ₽'
		}

		// ===== СТАРЫЙ РАСЧЁТ ДЛЯ КАЛЬКУЛЯТОРА =====
		if (resPrincipal) resPrincipal.textContent = fmt(principal)
		if (resFee) resFee.textContent = fmt(fee)
		if (resTotal) resTotal.textContent = fmt(total)
		if (rateEl) rateEl.textContent = (DAILY_RATE * 100).toFixed(1) + '%'
	}

	function syncPair(inputEl, rangeEl, min, max) {
		const v = clamp(Number(inputEl.value || 0), min, max)
		inputEl.value = v
		rangeEl.value = v
	}

	if (amount && amountRange) {
		amount.addEventListener('input', () => {
			syncPair(amount, amountRange, 1000, 50000)
			calc()
		})
		amountRange.addEventListener('input', () => {
			amount.value = amountRange.value
			calc()
		})
	}
	if (days && daysRange) {
		days.addEventListener('input', () => {
			syncPair(days, daysRange, 1, 30)
			calc()
		})
		daysRange.addEventListener('input', () => {
			days.value = daysRange.value
			calc()
		})
	}
	calc()

	// ===== APPLY LOAN =====
	const applyBtn = $('#applyLoanBtn')
	const agree = $('#agree')
	const loanMsg = $('#loanMsg')
	const loanBanner = $('#loanBanner')
	const loanBAmount = $('#loanBAmount')
	const loanBDays = $('#loanBDays')
	const loanBFee = $('#loanBFee')
	const loanBTotal = $('#loanBTotal')

	const setMsg = t => {
		if (loanMsg) loanMsg.textContent = t || ''
	}

	if (applyBtn) {
		applyBtn.addEventListener('click', async () => {
			setMsg('')

			const token = getToken()
			if (!token) {
				setMsg('Чтобы оформить займ — войдите или зарегистрируйтесь.')
				setTimeout(() => (location.href = 'login.html'), 600)
				return
			}

			if (!agree?.checked) {
				setMsg('Нужно согласиться с условиями.')
				return
			}

			const A = Number(amount?.value || 0)
			const D = Number(days?.value || 0)

			const res = await fetch('/api/loan/apply', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json', Authorization: token },
				body: JSON.stringify({ amount: A, days: D, agreed: true }),
			})

			const data = await res.json()
			if (!data.success) {
				setMsg(data.error || 'Не удалось оформить займ')
				return
			}

			if (loanBAmount)
				loanBAmount.textContent =
					Number(data.loan.amount).toLocaleString('ru-RU') + ' ₽'
			if (loanBDays) loanBDays.textContent = data.loan.days + ' дней'
			if (loanBFee)
				loanBFee.textContent =
					Number(data.loan.fee).toLocaleString('ru-RU') + ' ₽'
			if (loanBTotal)
				loanBTotal.textContent =
					Number(data.loan.total).toLocaleString('ru-RU') + ' ₽'
			if (loanBanner) loanBanner.hidden = false

			refreshMockFromProfile()
			renderAuthActions()
		})
	}

	// FAQ
	$$('.faq__q').forEach(btn => {
		btn.addEventListener('click', () => {
			const expanded = btn.getAttribute('aria-expanded') === 'true'
			const panel = btn.parentElement?.querySelector('.faq__a')
			btn.setAttribute('aria-expanded', String(!expanded))
			if (panel) panel.hidden = expanded
		})
	})
})()
