/* =====================================================================
   ██████  CONFIGURAÇÃO — PREENCHA AQUI ANTES DE PUBLICAR  ██████
   ---------------------------------------------------------------------
   Estas chaves são PÚBLICAS por natureza (ficam visíveis no navegador).
   A segurança do banco vem das regras (RLS) do schema.sql.
   NUNCA coloque aqui a chave "service_role" do Supabase.
   ===================================================================== */
const SUPABASE_URL        = 'https://mnmgavfvcdjishehwhwm.supabase.co';// Supabase > Project Settings > API > Project URL
const SUPABASE_ANON_KEY   = 'sb_publishable_SRtaZsdFvVuC0AEN_R-eXA_G6AjwBSc';// Supabase > Project Settings > API > anon public
const EMAILJS_PUBLIC_KEY  = 'SUA_PUBLIC_KEY_DO_EMAILJS';         // EmailJS > Account > Public Key
const EMAILJS_SERVICE_ID  = 'SEU_SERVICE_ID';                    // EmailJS > Email Services > Service ID
const EMAILJS_TEMPLATE_ID = 'SEU_TEMPLATE_ID';                   // EmailJS > Email Templates > Template ID

/* Opcional */
const LINK_INICIO     = '';   // endereço da página de apresentação; deixe '' para esconder o link "Voltar ao início"
const DIAS_A_FRENTE   = 30;   // quantos dias à frente o cliente pode agendar (o banco aceita até 60)
const ATUALIZA_CADA_S = 10;   // de quantos em quantos segundos a agenda é reconsultada na tela
/* ===================================================================== */

(function () {
  'use strict';

  /* ---------- Dados do negócio ---------- */
  const SERVICOS = [
    { id: 'cabelo', nome: 'Corte de Cabelo',         min: 30, preco: 40 },
    { id: 'barba',  nome: 'Corte de Barba',          min: 30, preco: 30 },
    { id: 'combo',  nome: 'Corte de Cabelo e Barba', min: 60, preco: 65 }
  ];
  const PROFISSIONAIS = [
    { id: 'jose', dias: [1,2,3,4,5], nome: 'José', tag: 'O mais experiente',
      desc: 'Corte perfeito garantido: é só sentar e confiar. Em troca, segure a onda com a conversa sobre dívidas e dor nas costas.',
      recado: 'O José já está afiando a navalha (e preparando as reclamações sobre as costas).' },
    { id: 'marcelo', dias: [3,4,5,6], nome: 'Marcelo', tag: 'O bom vivant',
      desc: 'O corte fica bacana, mas ele pode decidir tirar dois dedos a mais do que você pediu. Compensa: a conversa é uma barra e o tempo voa.',
      recado: 'O Marcelo já separou as melhores histórias. Prepare o sorriso (e o cabelo, que pode ficar mais curto).' },
    { id: 'bruninho', dias: [1,2,4,6], nome: 'Bruninho', tag: 'O estagiário',
      desc: 'Tenta seguir o seu pedido à risca, mas o corte não fica lá essas coisas. Ele está começando e você ganha fofoca de graça.',
      recado: 'O Bruninho está ansioso pra te atender (e cheio de fofocas novas).' }
  ];
  const ABRE = 9 * 60, ULTIMO_INICIO = 18 * 60, PASSO = 30;
  const SEMANA = ['Dom','Seg','Ter','Qua','Qui','Sex','Sáb'];
  const MESES  = ['janeiro','fevereiro','março','abril','maio','junho','julho','agosto','setembro','outubro','novembro','dezembro'];
  const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
  const MSG_CONFLITO = 'Ops! Alguém acabou de reservar esse horário. Escolha outro horário disponível.';

  /* ---------- Utilidades ---------- */
  const $ = id => document.getElementById(id);
  const brl = v => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
  const hhmm = m => String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0');
  const toMin = t => { const [h, m] = t.split(':').map(Number); return h * 60 + m; };
  const iso = d => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  const parseIso = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
  const fmtLong = s => { const d = parseIso(s); return SEMANA[d.getDay()] + ', ' + d.getDate() + ' de ' + MESES[d.getMonth()] + ' de ' + d.getFullYear(); };
  const fmtCurta = s => { const d = parseIso(s); return SEMANA[d.getDay()] + ', ' + String(d.getDate()).padStart(2, '0') + '/' + String(d.getMonth() + 1).padStart(2, '0'); };
  const svc = id => SERVICOS.find(s => s.id === id);
  const svcPorNome = nome => SERVICOS.find(s => s.nome === nome);
  const pro = id => PROFISSIONAIS.find(p => p.id === id) || PROFISSIONAIS[0];
  const diasTxt = p => p.dias.map(d => SEMANA[d]).join(' · ');
  const novoId = () => (window.crypto && crypto.randomUUID) ? crypto.randomUUID()
    : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => { const r = Math.random() * 16 | 0; return (c === 'x' ? r : (r & 3 | 8)).toString(16); });
  const blocos = (inicio, min) => { const a = []; for (let t = toMin(inicio); t < toMin(inicio) + min; t += PASSO) a.push(hhmm(t)); return a; };

  function rows(el, items) {
    el.innerHTML = '';
    items.forEach(([k, v, cls]) => {
      const d = document.createElement('div'); if (cls) d.className = cls;
      const a = document.createElement('span'), b = document.createElement('span');
      a.textContent = k; b.textContent = v; d.append(a, b); el.appendChild(d);
    });
  }
  function toast(m) {
    const t = $('toast'); t.textContent = m; t.classList.add('on');
    clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove('on'), 4000);
  }

  /* ---------- Serviços externos ---------- */
  const configurado = ![SUPABASE_URL, SUPABASE_ANON_KEY, EMAILJS_PUBLIC_KEY, EMAILJS_SERVICE_ID, EMAILJS_TEMPLATE_ID]
    .some(v => /SEU-PROJETO|SUA_|SEU_/.test(v));
  const sbOk = !/SEU-PROJETO|SUA_/.test(SUPABASE_URL + SUPABASE_ANON_KEY) && window.supabase;
  const sb = sbOk ? window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY, { auth: { persistSession: true, autoRefreshToken: true } }) : null;
  const emailOk = !/SUA_|SEU_/.test(EMAILJS_PUBLIC_KEY + EMAILJS_SERVICE_ID + EMAILJS_TEMPLATE_ID) && window.emailjs;
  if (emailOk) emailjs.init({ publicKey: EMAILJS_PUBLIC_KEY });
  if (!sbOk) $('cfgWarn').hidden = false;   // o aviso só cobra o Supabase; sem EmailJS o agendamento funciona, só não sai o e-mail
  if (LINK_INICIO) { const a = $('backLink'); a.href = LINK_INICIO; a.hidden = false; }

  /* =====================================================================
     CONTA DO CLIENTE (login por código enviado ao e-mail — Supabase Auth)
     ===================================================================== */
  let user = null, nomeConhecido = '', pEmailLogado = null;
  const rotaAtual = () => location.hash === '#painel' ? 'painel' : location.hash === '#conta' ? 'conta' : 'agendar';
  const nomeDaConta = () => (user && ((user.user_metadata || {}).nome || nomeConhecido)) || '';

  // com cliente logado: e-mail (e nome, se já conhecido) vêm preenchidos e travados
  function aplicarUsuario() {
    const em = $('email'), nm = $('nome'), hint = $('emailHint');
    if (user && user.email) {
      em.value = user.email; em.disabled = true;
      const n = nomeDaConta();
      if (n) { nm.value = n; nm.disabled = true; } else nm.disabled = false;
      hint.textContent = 'Você está logado: a confirmação vai para este e-mail.';
    } else {
      if (em.disabled) em.value = ''; em.disabled = false;
      if (nm.disabled) nm.value = ''; nm.disabled = false;
      hint.textContent = 'Enviaremos a confirmação do agendamento para este e-mail.';
    }
  }
  function renderTopo() {
    const a = $('acct'); a.innerHTML = '';
    const btn = (txt, cls, fn) => { const b = document.createElement('button'); b.type = 'button'; if (cls) b.className = cls; b.textContent = txt; b.onclick = fn; return b; };
    const mail = e => { const sp = document.createElement('span'); sp.textContent = e; sp.title = e; return sp; };
    if (rotaAtual() === 'painel') {
      a.append(btn('Agendamento', 'ghost', () => { location.hash = 'agendar'; }));
      if (!pEmailLogado) return;
      a.append(mail(pEmailLogado), btn('Sair', 'ghost', async () => { await sb.auth.signOut(); mostrarLogin(); toast('Você saiu do painel.'); }));
      return;
    }
    if (!sb) return;
    if (!user) return;   // sem botão "Entrar" na barra: o login aparece só depois de agendar ou em #conta
    a.append(mail(user.email));
    if (rotaAtual() !== 'conta') a.append(btn('Meus horários', '', () => { location.hash = 'conta'; }));
    a.append(btn('Sair', 'ghost', async () => { await sb.auth.signOut(); toast('Você saiu da sua conta.'); if (rotaAtual() === 'conta') location.hash = 'agendar'; }));
  }

  /* ---- janela de login: 1) e-mail → 2) código ---- */
  let lEmail = '', lTimer = null;
  function lErro(t) { $('lErr').textContent = t || ''; }
  function mostrarPasso(n) {
    $('lForm1').hidden = n !== 1; $('lForm2').hidden = n !== 2;
    $('lT').textContent = n === 1 ? 'Entrar' : 'Digite o código';
    $('lP').textContent = n === 1
      ? 'Digite o seu e-mail e enviaremos um código de verificação. Sem senha para decorar.'
      : 'Enviamos um código para ' + lEmail + '. Ele chega em instantes. Se não achar, olhe o spam.';
    lErro(''); $(n === 1 ? 'lEmail' : 'lCode').focus();
  }
  function abrirLogin(emailInicial) {
    if (!sb) { toast('O sistema ainda não foi configurado (chaves do Supabase).'); return; }
    if (emailInicial) $('lEmail').value = emailInicial;
    lEmail = ''; $('lCode').value = ''; clearInterval(lTimer);
    $('lDlg').classList.add('open'); mostrarPasso(1);
  }
  function fecharLogin() { $('lDlg').classList.remove('open'); clearInterval(lTimer); lErro(''); }
  function cooldown(seg) {
    const b = $('lResend'); clearInterval(lTimer); let r = seg;
    const pinta = () => { b.disabled = r > 0; b.textContent = r > 0 ? 'Reenviar código em ' + r + 's' : 'Reenviar código'; };
    pinta(); lTimer = setInterval(() => { r--; pinta(); if (r <= 0) clearInterval(lTimer); }, 1000);
  }
  function erroLogin(error, etapa) {
    const m = String(error && (error.code || error.message) || '').toLowerCase(), st = error && error.status;
    if (st === 429 || /rate|seconds|too many/.test(m)) return etapa === 'envio'
      ? 'Aguarde cerca de 1 minuto antes de pedir outro código (ou o limite de e-mails foi atingido; tente mais tarde).'
      : 'Muitas tentativas. Aguarde um instante e tente de novo.';
    if (etapa === 'codigo') return 'Código inválido ou vencido. Confira os números ou peça um novo código.';
    return 'Não foi possível enviar o código agora. Confira o e-mail e tente de novo em instantes.';
  }
  async function enviarCodigo(email, reenvio) {
    lErro(''); const b = $(reenvio ? 'lResend' : 'lSend'); b.disabled = true;
    const txt = b.textContent; if (!reenvio) b.textContent = 'Enviando…';
    try {
      const { error } = await sb.auth.signInWithOtp({ email, options: { shouldCreateUser: true } });
      if (error) { lErro(erroLogin(error, 'envio')); if (reenvio) cooldown(30); return false; }
      lEmail = email; $('lCode').value = ''; mostrarPasso(2); cooldown(60); return true;
    } catch (ex) { lErro('Sem conexão com o servidor. Tente de novo.'); return false; }
    finally { if (!reenvio) { b.disabled = false; b.textContent = txt; } }
  }
  $('lForm1').addEventListener('submit', e => {
    e.preventDefault(); const email = $('lEmail').value.trim().toLowerCase();
    if (!EMAIL_RE.test(email)) { lErro('Informe um e-mail válido.'); $('lEmail').focus(); return; }
    enviarCodigo(email, false);
  });
  $('lResend').onclick = () => { if (lEmail) enviarCodigo(lEmail, true); };
  $('lBack').onclick = () => { clearInterval(lTimer); mostrarPasso(1); };
  $('lCancel').onclick = fecharLogin;
  $('lCode').addEventListener('input', e => { e.target.value = e.target.value.replace(/\D/g, '').slice(0, 10); });
  $('lForm2').addEventListener('submit', async e => {
    e.preventDefault(); const token = $('lCode').value.trim();
    if (token.length < 6) { lErro('Digite o código completo que chegou no seu e-mail.'); $('lCode').focus(); return; }
    lErro(''); const b = $('lVerify'); b.disabled = true; b.textContent = 'Entrando…';
    try {
      const { data, error } = await sb.auth.verifyOtp({ email: lEmail, token, type: 'email' });
      if (error || !data || !data.user) { lErro(erroLogin(error, 'codigo')); $('lCode').select(); return; }
      user = data.user; fecharLogin(); aplicarUsuario(); toast('Você entrou! Bem-vindo(a).');
      if (rotaAtual() === 'conta') rota(); else location.hash = 'conta';
    } catch (ex) { lErro('Sem conexão com o servidor. Tente de novo.'); }
    finally { b.disabled = false; b.textContent = 'Entrar'; }
  });

  /* ---- Meus horários ---- */
  async function carregarConta() {
    if (!sb) return;
    const out = !user; $('cOut').hidden = !out; $('cIn').hidden = out;
    if (out) return;
    $('cHello').textContent = 'Agendamentos feitos com ' + user.email + '.';
    const { data, error } = await sb.from('agendamentos').select('*')
      .order('data_agendamento', { ascending: true }).order('horario_inicio', { ascending: true }).limit(200);
    if (error) { $('cHint').textContent = 'Não foi possível carregar seus horários. Recarregue a página.'; return; }
    $('cHint').textContent = '';
    const lista = data || [];
    if (lista.length && !(user.user_metadata || {}).nome) { nomeConhecido = lista[lista.length - 1].cliente_nome; aplicarUsuario(); }
    const agora = new Date(), inicio = a => new Date(a.data_agendamento + 'T' + a.horario_inicio.slice(0, 5) + ':00');
    renderLista($('cProx'), lista.filter(a => inicio(a) > agora), false, 'Você não tem horários marcados. Que tal marcar um agora?');
    renderLista($('cPass'), lista.filter(a => inicio(a) <= agora).reverse().slice(0, 10), true, 'Nada por aqui ainda.');
  }
  function renderLista(box, lista, passado, vazio) {
    box.innerHTML = '';
    lista.forEach(a => {
      const hi = a.horario_inicio.slice(0, 5), s = svcPorNome(a.servico);
      const el = document.createElement('div'); el.className = 'ag mine' + (passado ? ' past' : ''); el.style.setProperty('--c', CORES[a.profissional] || 'var(--y)');
      const t = document.createElement('div'); t.className = 't'; t.textContent = hi;
      const sm0 = document.createElement('small'); sm0.textContent = fmtCurta(a.data_agendamento); t.appendChild(sm0);
      const info = document.createElement('div');
      const nm = document.createElement('b'); nm.textContent = a.servico;
      const l1 = document.createElement('small'); l1.textContent = pro(a.profissional).nome + ' · ' + hi + ' às ' + hhmm(toMin(hi) + a.duracao_minutos) + (s ? ' · ' + brl(s.preco) : '');
      const l2 = document.createElement('small'); l2.textContent = 'Código ' + a.id.slice(0, 8).toUpperCase();
      info.append(nm, l1, l2); el.append(t, info);
      if (!passado) { const x = document.createElement('button'); x.type = 'button'; x.textContent = 'Cancelar'; x.onclick = () => perguntarCancelar(a, x); el.appendChild(x); }
      box.appendChild(el);
    });
    if (!lista.length) { const e = document.createElement('div'); e.className = 'ag empty'; e.textContent = vazio; box.appendChild(e); }
  }
  $('cEntrar').onclick = () => abrirLogin();
  $('cNovo').onclick = () => { location.hash = 'agendar'; window.scrollTo({ top: 0, behavior: 'smooth' }); };

  /* =====================================================================
     AGENDAMENTO (clientes)
     ===================================================================== */
  let state = { service: null, pro: null, date: null, time: null };
  let calView = null, dayMsg = '';
  let occ = new Set(), occStatus = 'idle', occReq = 0, enviando = false;

  /* ---- disponibilidade (consulta a VIEW pública: só barbeiro, data e horários) ---- */
  async function buscarOcupados(proId, data) {
    const { data: rowsDb, error } = await sb.from('horarios_ocupados_publico')
      .select('horarios_ocupados').eq('profissional', proId).eq('data_agendamento', data);
    if (error) throw error;
    return new Set(rowsDb.flatMap(r => r.horarios_ocupados));
  }
  async function carregarOcupados(silencioso) {
    if (!state.pro || !state.date) return;
    if (!sb) { occStatus = 'error'; renderSlots(); return; }
    const req = ++occReq;
    if (!silencioso) { occStatus = 'loading'; renderSlots(); }
    try {
      const s = await buscarOcupados(state.pro, state.date);
      if (req !== occReq) return;
      occ = s; occStatus = 'ok';
      if (state.time && !livre(state.time, svc(state.service).min)) {
        state.time = null; toast('Esse horário acabou de ser ocupado. Escolha outro.');
      }
      renderSteps(); renderSlots(); renderPreview();
    } catch (e) {
      if (req !== occReq) return;
      if (!silencioso) { occStatus = 'error'; renderSlots(); }   // falha silenciosa (reconsulta automática) não mexe na tela
    }
  }
  // um horário só está livre se TODOS os blocos de 30 min do serviço estão livres
  // (combo de 60 min: o bloco escolhido + o seguinte)
  function livre(inicio, min) { return blocos(inicio, min).every(b => !occ.has(b)); }

  /* ---- passos ---- */
  function renderSteps() {
    const labels = ['Serviço', 'Barbeiro', 'Dia', 'Hora', 'Dados'];
    const cur = !state.service ? 0 : !state.pro ? 1 : !state.date ? 2 : !state.time ? 3 : 4;
    const box = $('steps'); box.innerHTML = '';
    labels.forEach((l, i) => { const d = document.createElement('div'); d.textContent = l; d.className = i < cur ? 'done' : i === cur ? 'on' : ''; box.appendChild(d); });
    $('sp').classList.toggle('off', !state.service);
    $('s2').classList.toggle('off', !state.pro);
    $('s3').classList.toggle('off', !state.date);
    $('s4').classList.toggle('off', !state.time);
  }
  function renderServices() {
    const box = $('services'); box.innerHTML = '';
    SERVICOS.forEach(s => {
      const b = document.createElement('button'); b.type = 'button'; b.className = 'opt' + (state.service === s.id ? ' sel' : '');
      const l = document.createElement('div');
      const t = document.createElement('b'); t.textContent = s.nome;
      const sm = document.createElement('small'); sm.textContent = 'Duração: ' + s.min + ' minutos';
      l.append(t, sm);
      const p = document.createElement('div'); p.className = 'price'; p.textContent = brl(s.preco);
      b.append(l, p);
      b.onclick = () => { state.service = s.id; state.time = null; renderAll(); $('sp').scrollIntoView({ behavior: 'smooth', block: 'nearest' }); };
      box.appendChild(b);
    });
  }
  const FUNDOS = {
    jose: 'radial-gradient(circle at 30% 18%,#8a6ab8,#3e2a66 72%)',
    marcelo: 'radial-gradient(circle at 30% 18%,#b95a5a,#5a1f2a 72%)',
    bruninho: 'radial-gradient(circle at 30% 18%,#e0b04a,#a8701f 72%)'
  };
  function renderPros() {
    const box = $('pros'); box.innerHTML = '';
    PROFISSIONAIS.forEach(p => {
      const b = document.createElement('button'); b.type = 'button'; b.className = 'pro' + (state.pro === p.id ? ' sel' : '');
      const av = document.createElement('div'); av.className = 'av';
      av.innerHTML = '<svg viewBox="22 14 156 195" preserveAspectRatio="xMidYMid slice" aria-hidden="true">' + (window.AVATARES && AVATARES[p.id] ? AVATARES[p.id] : '') + '</svg>';
      av.style.background = FUNDOS[p.id];
      const t = document.createElement('div');
      const n = document.createElement('b'); n.textContent = p.nome;
      const tg = document.createElement('span'); tg.className = 'tag'; tg.textContent = p.tag;
      const d = document.createElement('p'); d.textContent = p.desc;
      const dv = document.createElement('p'); dv.style.cssText = 'margin-top:8px;color:var(--y);font-weight:600'; dv.textContent = 'Atende: ' + diasTxt(p);
      t.append(n, tg, d, dv); b.append(av, t);
      b.onclick = () => {
        dayMsg = ''; state.pro = p.id; state.time = null;
        if (state.date && !p.dias.includes(parseIso(state.date).getDay())) state.date = null;
        occ = new Set(); occStatus = 'idle'; renderAll();
        if (state.date) carregarOcupados();
        $('s2').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      };
      box.appendChild(b);
    });
  }

  /* ---- calendário ---- */
  function renderDays() {
    const box = $('cal'); box.innerHTML = '';
    const hoje = new Date(); hoje.setHours(0, 0, 0, 0);
    const ultimo = new Date(hoje); ultimo.setDate(hoje.getDate() + Math.min(DIAS_A_FRENTE, 60));
    if (!calView) calView = { y: hoje.getFullYear(), m: hoje.getMonth() };
    const p = state.pro ? pro(state.pro) : null;
    const ok = d => d >= hoje && d <= ultimo && d.getDay() !== 0 && (!p || p.dias.includes(d.getDay()));
    const idx = (y, m) => y * 12 + m, cur = idx(calView.y, calView.m);
    const mover = n => { const d = new Date(calView.y, calView.m + n, 1); calView = { y: d.getFullYear(), m: d.getMonth() }; dayMsg = ''; renderDays(); };
    const h = document.createElement('div'); h.className = 'cal-h';
    const pv = document.createElement('button'); pv.type = 'button'; pv.className = 'cal-nav'; pv.textContent = '‹'; pv.setAttribute('aria-label', 'Mês anterior');
    pv.disabled = cur <= idx(hoje.getFullYear(), hoje.getMonth()); pv.onclick = () => mover(-1);
    const nx = document.createElement('button'); nx.type = 'button'; nx.className = 'cal-nav'; nx.textContent = '›'; nx.setAttribute('aria-label', 'Próximo mês');
    nx.disabled = cur >= idx(ultimo.getFullYear(), ultimo.getMonth()); nx.onclick = () => mover(1);
    const tt = document.createElement('strong'); tt.textContent = MESES[calView.m] + ' de ' + calView.y;
    h.append(pv, tt, nx); box.appendChild(h);
    const w = document.createElement('div'); w.className = 'cal-w';
    SEMANA.forEach(n => { const e = document.createElement('span'); e.textContent = n; w.appendChild(e); }); box.appendChild(w);
    const g = document.createElement('div'); g.className = 'cal-g';
    const primeiro = new Date(calView.y, calView.m, 1).getDay(), total = new Date(calView.y, calView.m + 1, 0).getDate();
    for (let i = 0; i < primeiro; i++) { const e = document.createElement('span'); e.className = 'dc blank'; g.appendChild(e); }
    for (let n = 1; n <= total; n++) {
      const d = new Date(calView.y, calView.m, n), k = iso(d), liberado = ok(d);
      const b = document.createElement('button'); b.type = 'button'; b.textContent = n;
      b.className = 'dc' + (liberado ? '' : ' na') + (state.date === k ? ' sel' : '') + (k === iso(hoje) ? ' today' : '');
      b.setAttribute('aria-label', fmtLong(k) + (liberado ? '' : ' — indisponível'));
      if (!liberado) b.setAttribute('aria-disabled', 'true');
      b.onclick = () => {
        if (!liberado) { dayMsg = fmtLong(k) + ': indisponível' + (p ? ' para ' + p.nome : '') + '.'; renderDays(); return; }
        dayMsg = ''; state.date = k; state.time = null; occ = new Set(); renderAll();
        carregarOcupados(); $('s3').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      };
      g.appendChild(b);
    }
    box.appendChild(g);
    const lg = document.createElement('div'); lg.className = 'cal-leg';
    lg.innerHTML = '<span><i></i>Disponível</span><span><i class="l-na"></i>Indisponível</span><span><i class="l-sel"></i>Escolhido</span>';
    box.appendChild(lg);
    $('dayHint').textContent = dayMsg || (p ? 'Dias disponíveis: ' + diasTxt(p) + '.' : '');
  }

  /* ---- horários (consultados no banco a cada data escolhida) ---- */
  function renderSlots() {
    const box = $('slots'), hint = $('slotHint'); box.innerHTML = ''; hint.textContent = '';
    box.classList.toggle('loading', occStatus === 'loading');
    if (!state.date || !state.service || !state.pro) return;
    const s = svc(state.service);
    const agora = new Date(), hojeSel = state.date === iso(agora), agoraMin = agora.getHours() * 60 + agora.getMinutes();
    let livres = 0;
    for (let t = ABRE; t <= ULTIMO_INICIO; t += PASSO) {
      const b = document.createElement('button'); b.type = 'button'; b.textContent = hhmm(t);
      const passou = hojeSel && t <= agoraMin;
      const ok = occStatus === 'ok' && !passou && livre(hhmm(t), s.min);
      b.disabled = !ok; if (ok) livres++;
      b.className = 'slot' + (state.time === hhmm(t) ? ' sel' : '');
      b.onclick = () => { state.time = hhmm(t); $('slotAlert').hidden = true; renderAll(); $('s4').scrollIntoView({ behavior: 'smooth', block: 'nearest' }); };
      box.appendChild(b);
    }
    if (occStatus === 'loading') { hint.textContent = 'Consultando a agenda…'; return; }
    if (occStatus === 'error') {
      hint.textContent = 'Não conseguimos consultar a agenda agora. ';
      const r = document.createElement('button'); r.type = 'button'; r.className = 'linkbtn'; r.textContent = 'Tentar de novo';
      r.onclick = () => carregarOcupados(); hint.appendChild(r); return;
    }
    hint.textContent = livres
      ? (s.min === 60 ? 'Este serviço ocupa 60 minutos: o horário seguinte também será reservado. Horários riscados já estão ocupados.' : 'Os horários riscados já estão ocupados.')
      : 'Tá lotado nesse dia! Escolha outro.';
  }
  function renderPreview() {
    if (!state.time) { $('preview').innerHTML = ''; return; }
    const s = svc(state.service);
    rows($('preview'), [['Serviço', s.nome], ['Barbeiro', pro(state.pro).nome], ['Data', fmtLong(state.date)],
      ['Horário', state.time + ' às ' + hhmm(toMin(state.time) + s.min)], ['Valor', brl(s.preco), 'tot']]);
  }
  function renderAll() { renderSteps(); renderServices(); renderPros(); renderDays(); renderSlots(); renderPreview(); }
  function resetBooking() {
    dayMsg = ''; calView = null; state = { service: null, pro: null, date: null, time: null };
    occ = new Set(); occStatus = 'idle'; occReq++;
    $('form').reset(); $('err').textContent = ''; $('slotAlert').hidden = true; renderAll(); aplicarUsuario();
  }

  /* ---- telefone: máscara simples (71) 99999-9999 ---- */
  $('tel').addEventListener('input', e => {
    let d = e.target.value.replace(/\D/g, '').slice(0, 11), o = d;
    if (d.length > 2) o = '(' + d.slice(0, 2) + ') ' + d.slice(2, d.length > 10 ? 7 : 6) + (d.length > (d.length > 10 ? 7 : 6) ? '-' + d.slice(d.length > 10 ? 7 : 6) : '');
    else if (d.length) o = '(' + d;
    e.target.value = o;
  });

  /* ---- confirmar: grava no banco; só depois dispara o e-mail ---- */
  function mensagemErro(error) {
    const m = String(error && error.message || '');
    if ((error && error.code === '23505') || m.includes('HORARIO_OCUPADO')) return { tipo: 'conflito', texto: MSG_CONFLITO };
    if (m.includes('LIMITE_EMAIL')) return { tipo: 'form', texto: 'Esse e-mail já tem vários agendamentos futuros. Aguarde um deles passar ou fale com a barbearia.' };
    if (m.includes('DADOS_INVALIDOS')) return { tipo: 'form', texto: m.replace(/^.*DADOS_INVALIDOS:\s*/, '').replace(/\s*$/, '') };
    return { tipo: 'form', texto: 'Não foi possível concluir o agendamento agora. Verifique sua conexão e tente de novo.' };
  }
  function mostrarConflito(texto) {
    state.time = null; renderAll();
    const a = $('slotAlert'); a.textContent = texto; a.hidden = false;
    carregarOcupados();
    $('s3').scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
  $('form').addEventListener('submit', async e => {
    e.preventDefault(); if (enviando) return;
    const err = $('err'); err.textContent = '';
    const nome = $('nome').value.trim(), email = (user && user.email ? user.email : $('email').value).trim().toLowerCase(), tel = $('tel').value.trim();
    if (nome.length < 2) { err.textContent = 'Diga o seu nome aí!'; $('nome').focus(); return; }
    if (!EMAIL_RE.test(email)) { err.textContent = 'Informe um e-mail válido: é para ele que enviamos a confirmação.'; $('email').focus(); return; }
    if (tel && tel.replace(/\D/g, '').length < 10) { err.textContent = 'Telefone incompleto. Confira o DDD e o número ou deixe em branco.'; $('tel').focus(); return; }
    if (!sb) { err.textContent = 'O sistema ainda não foi configurado (chaves do Supabase).'; return; }
    const s = svc(state.service);
    const reg = {
      id: novoId(), cliente_nome: nome, cliente_email: email, cliente_telefone: tel || null,
      servico: s.nome, profissional: state.pro, duracao_minutos: s.min,
      data_agendamento: state.date, horario_inicio: state.time + ':00',
      horarios_ocupados: blocos(state.time, s.min)   // o banco recalcula e valida de novo
    };
    enviando = true; const btn = $('btnConfirmar'); btn.disabled = true; btn.textContent = 'Reservando…';
    try {
      const { error } = await sb.from('agendamentos').insert(reg);   // a trava anti-conflito roda no banco
      if (error) {
        const r = mensagemErro(error);
        if (r.tipo === 'conflito') mostrarConflito(r.texto); else err.textContent = r.texto;
        return;
      }
      if (user && !(user.user_metadata || {}).nome) { nomeConhecido = nome; sb.auth.updateUser({ data: { nome } }).catch(() => {}); }
      abrirConfirmacao(reg);
    } catch (ex) {
      err.textContent = 'Sem conexão com o servidor. Tente de novo em instantes.';
    } finally {
      enviando = false; btn.disabled = false; btn.textContent = 'Garantir meu horário';
    }
  });

  /* ---- e-mail de confirmação (EmailJS) ---- */
  async function enviarEmail(reg) {
    if (!emailOk) return false;
    const s = svcPorNome(reg.servico), p = pro(reg.profissional);
    try {
      await emailjs.send(EMAILJS_SERVICE_ID, EMAILJS_TEMPLATE_ID, {
        to_email: reg.cliente_email,
        to_name: reg.cliente_nome,
        servico: reg.servico,
        profissional: p.nome,
        data: fmtLong(reg.data_agendamento),
        horario: reg.horario_inicio.slice(0, 5) + ' às ' + hhmm(toMin(reg.horario_inicio.slice(0, 5)) + reg.duracao_minutos),
        duracao: reg.duracao_minutos + ' minutos',
        valor: brl(s.preco),
        codigo: reg.id.slice(0, 8).toUpperCase(),
        mensagem: 'Seu horário na Barbearia Navalha está garantido! Chegue com uns 5 minutinhos de antecedência e prepare o visual: aqui o estilo é de sobra.',
        recado_barbeiro: p.recado
      });
      return true;
    } catch (ex) { console.warn('EmailJS falhou:', ex); return false; }
  }
  let cEmail = '';
  function abrirConfirmacao(reg) {
    cEmail = reg.cliente_email;
    const logado = !!(user && user.email && user.email.toLowerCase() === reg.cliente_email);
    $('cLogin').textContent = logado ? 'Meus horários' : 'Fazer login';
    const s = svcPorNome(reg.servico), hi = reg.horario_inicio.slice(0, 5);
    rows($('cS'), [['Cliente', reg.cliente_nome], ['E-mail', reg.cliente_email], ['Serviço', reg.servico], ['Barbeiro', pro(reg.profissional).nome],
      ['Data', fmtLong(reg.data_agendamento)], ['Horário', hi + ' às ' + hhmm(toMin(hi) + reg.duracao_minutos)],
      ['Duração', reg.duracao_minutos + ' minutos'], ['Valor', brl(s.preco), 'tot'], ['Código', reg.id.slice(0, 8).toUpperCase()]]);
    const n = $('cNote'); n.className = 'note'; n.textContent = 'Enviando a confirmação para ' + reg.cliente_email + '…';
    $('cDlg').classList.add('open'); $('cFechar').focus();
    const extra = logado ? ' Para ver ou cancelar seus horários, abra “Meus horários”.' : ' Para ver seus agendamentos, faça login com este e-mail.';
    if (!emailOk) { n.className = 'note ok2'; n.textContent = 'Seu horário está garantido! Anote o código acima.' + extra; return; }
    enviarEmail(reg).then(ok => {
      if (ok) { n.className = 'note ok2'; n.textContent = 'Pronto! Enviamos a confirmação para ' + reg.cliente_email + '. Se não encontrar, olhe a caixa de spam.' + extra; }
      else { n.className = 'note warn'; n.textContent = 'Seu horário está garantido, mas não conseguimos enviar o e-mail de confirmação. Anote o código acima.' + extra; }
    });
  }
  function fecharConfirmacao() { $('cDlg').classList.remove('open'); resetBooking(); window.scrollTo({ top: 0, behavior: 'smooth' }); }
  $('cFechar').onclick = fecharConfirmacao;
  $('cLogin').onclick = () => {
    const email = cEmail, logado = !!user;
    $('cDlg').classList.remove('open'); resetBooking();
    if (logado) { location.hash = 'conta'; window.scrollTo({ top: 0 }); } else abrirLogin(email);
  };

  /* ---- agenda "ao vivo": reconsulta periodicamente e ao voltar para a aba ---- */
  setInterval(() => { if (!document.hidden && !$('viewBook').hidden && state.date && state.pro) carregarOcupados(true); }, ATUALIZA_CADA_S * 1000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden && state.date && state.pro) carregarOcupados(true); });

  /* =====================================================================
     PAINEL DO BARBEIRO  (acesso: #painel — exige login do Supabase Auth)
     ===================================================================== */
  let pDate = iso(new Date()), pFiltro = 'todos', pLista = [], pTimer = null, pAutorizado = false;

  async function iniciarPainel() {
    if (!sb) { $('pLogin').hidden = false; $('pPanel').hidden = true; $('pErr').textContent = 'Configure as chaves do Supabase no script.js.'; return; }
    const { data } = await sb.auth.getSession();
    if (!data.session) { mostrarLogin(); return; }
    await validarBarbeiro(data.session);
  }
  function mostrarLogin() {
    pAutorizado = false; pEmailLogado = null; clearInterval(pTimer);
    $('pLogin').hidden = false; $('pPanel').hidden = true; renderTopo();
  }
  async function validarBarbeiro(session) {
    const { data, error } = await sb.rpc('is_barbeiro');
    if (error || data !== true) {
      mostrarLogin();   // não faz signOut: pode ser um cliente logado, que continua logado
      $('pErr').textContent = 'Esta conta não tem acesso ao painel da barbearia.'; return;
    }
    pAutorizado = true; $('pLogin').hidden = true; $('pPanel').hidden = false;
    pEmailLogado = session.user.email; renderTopo(); $('pData').value = pDate; renderChips();
    await carregarAgenda();
    clearInterval(pTimer); pTimer = setInterval(() => { if (!document.hidden && pAutorizado && !$('viewPainel').hidden) carregarAgenda(true); }, 15000);
  }
  $('pForm').addEventListener('submit', async e => {
    e.preventDefault(); const err = $('pErr'); err.textContent = '';
    const email = $('pEmail').value.trim(), senha = $('pSenha').value;
    if (!EMAIL_RE.test(email) || !senha) { err.textContent = 'Informe e-mail e senha.'; return; }
    if (!sb) { err.textContent = 'Configure as chaves do Supabase no script.js.'; return; }
    const btn = $('pEntrar'); btn.disabled = true; btn.textContent = 'Entrando…';
    try {
      const { data, error } = await sb.auth.signInWithPassword({ email, password: senha });
      if (error) { err.textContent = 'E-mail ou senha incorretos.'; return; }
      $('pSenha').value = ''; await validarBarbeiro(data.session);
    } catch (ex) { err.textContent = 'Sem conexão com o servidor.'; }
    finally { btn.disabled = false; btn.textContent = 'Entrar'; }
  });

  async function carregarAgenda(silencioso) {
    if (!sb || !pAutorizado) return;
    const dia = pDate;
    const { data, error } = await sb.from('agendamentos').select('*').eq('data_agendamento', dia).order('horario_inicio', { ascending: true });
    if (dia !== pDate) return;
    if (error) { if (!silencioso) $('pHint').textContent = 'Não foi possível carregar a agenda. Tente atualizar.'; return; }
    $('pHint').textContent = ''; pLista = data || []; renderAgenda();
  }
  function renderChips() {
    const box = $('pChips'); box.innerHTML = '';
    [{ id: 'todos', nome: 'Todos' }, ...PROFISSIONAIS].forEach(p => {
      const b = document.createElement('button'); b.type = 'button'; b.className = 'chip' + (pFiltro === p.id ? ' on' : ''); b.textContent = p.nome;
      b.onclick = () => { pFiltro = p.id; renderChips(); renderAgenda(); }; box.appendChild(b);
    });
  }
  const CORES = { jose: 'var(--p)', marcelo: 'var(--m)', bruninho: 'var(--o)' };
  function renderAgenda() {
    const lista = pLista.filter(a => pFiltro === 'todos' || a.profissional === pFiltro);
    const box = $('pList'); box.innerHTML = '';
    let total = 0;
    lista.forEach(a => {
      const s = svcPorNome(a.servico); total += s ? s.preco : 0;
      const hi = a.horario_inicio.slice(0, 5);
      const el = document.createElement('div'); el.className = 'ag'; el.style.setProperty('--c', CORES[a.profissional] || 'var(--y)');
      const t = document.createElement('div'); t.className = 't'; t.textContent = hi;
      const sm0 = document.createElement('small'); sm0.textContent = 'até ' + hhmm(toMin(hi) + a.duracao_minutos); t.appendChild(sm0);
      const info = document.createElement('div');
      const nm = document.createElement('b'); nm.textContent = a.cliente_nome;
      const l1 = document.createElement('small'); l1.textContent = a.servico + ' · ' + pro(a.profissional).nome + ' · ' + a.duracao_minutos + ' min';
      const l2 = document.createElement('small');
      const em = document.createElement('a'); em.href = 'mailto:' + a.cliente_email; em.textContent = a.cliente_email; l2.appendChild(em);
      if (a.cliente_telefone) {
        l2.appendChild(document.createTextNode(' · '));
        const tl = document.createElement('a'); tl.href = 'tel:' + a.cliente_telefone.replace(/\D/g, ''); tl.textContent = a.cliente_telefone; l2.appendChild(tl);
      }
      const l3 = document.createElement('small'); l3.textContent = 'Código ' + a.id.slice(0, 8).toUpperCase();
      info.append(nm, l1, l2, l3);
      const x = document.createElement('button'); x.type = 'button'; x.textContent = 'Cancelar'; x.onclick = () => perguntarCancelar(a, x);
      el.append(t, info, x); box.appendChild(el);
    });
    if (!lista.length) { const e = document.createElement('div'); e.className = 'ag empty'; e.textContent = 'Nenhum agendamento para este dia.'; box.appendChild(e); }
    $('pCount').textContent = fmtLong(pDate) + ' · ' + lista.length + (lista.length === 1 ? ' agendamento' : ' agendamentos');
    $('pTotal').innerHTML = ''; const b = document.createElement('b'); b.textContent = brl(total); $('pTotal').append('Previsto: ', b);
  }
  function irParaDia(d) { pDate = d; $('pData').value = d; carregarAgenda(); }
  $('pPrev').onclick = () => { const d = parseIso(pDate); d.setDate(d.getDate() - 1); irParaDia(iso(d)); };
  $('pNext').onclick = () => { const d = parseIso(pDate); d.setDate(d.getDate() + 1); irParaDia(iso(d)); };
  $('pHoje').onclick = () => irParaDia(iso(new Date()));
  $('pAtualizar').onclick = () => carregarAgenda();
  $('pData').addEventListener('change', e => { if (e.target.value) irParaDia(e.target.value); });

  /* ---- cancelar (dupla verificação) — apaga no banco e libera o horário na hora ---- */
  let cancelando = null, cancelOpener = null;
  function perguntarCancelar(a, opener) {
    cancelando = a; cancelOpener = opener; const hi = a.horario_inicio.slice(0, 5);
    rows($('dS'), [['Cliente', a.cliente_nome], ['Serviço', a.servico], ['Barbeiro', pro(a.profissional).nome], ['Data', fmtLong(a.data_agendamento)], ['Horário', hi + ' às ' + hhmm(toMin(hi) + a.duracao_minutos)]]);
    $('dErr').textContent = ''; $('dlg').classList.add('open'); $('dBack').focus();
  }
  function fecharDlg() { $('dlg').classList.remove('open'); if (cancelOpener && document.contains(cancelOpener)) cancelOpener.focus(); cancelando = null; cancelOpener = null; }
  $('dBack').onclick = fecharDlg;
  $('dYes').onclick = async () => {
    if (!cancelando) return; const btn = $('dYes'); btn.disabled = true; btn.textContent = 'Cancelando…';
    try {
      const { data, error } = await sb.from('agendamentos').delete().eq('id', cancelando.id).select('id');
      if (error || !data || !data.length) { $('dErr').textContent = 'Não foi possível cancelar. Confira sua conexão e seu acesso.'; return; }
      cancelOpener = null; fecharDlg(); toast('Horário cancelado. Já está livre na agenda.'); if (rotaAtual() === 'conta') carregarConta(); else carregarAgenda();
    } catch (ex) { $('dErr').textContent = 'Sem conexão com o servidor.'; }
    finally { btn.disabled = false; btn.textContent = 'Sim, cancelar'; }
  };

  /* ---- janelas: Esc, foco preso e clique fora ---- */
  const OVL = [['dlg', fecharDlg], ['cDlg', fecharConfirmacao], ['lDlg', fecharLogin]];
  OVL.forEach(([id, fn]) => $(id).addEventListener('click', e => { if (e.target === $(id)) fn(); }));
  document.addEventListener('keydown', e => {
    const o = OVL.find(([id]) => $(id).classList.contains('open')); if (!o) return;
    if (e.key === 'Escape') { o[1](); return; }
    if (e.key === 'Tab') {
      const f = [...$(o[0]).querySelectorAll('button:not([disabled]),input:not([disabled])')].filter(el => el.offsetParent !== null);
      if (!f.length) return; const i = f.indexOf(document.activeElement); e.preventDefault();
      f[(i + (e.shiftKey ? -1 : 1) + f.length) % f.length].focus();
    }
  });

  /* ---- navegação entre cliente e painel (#painel) ---- */
  function rota() {
    const r = rotaAtual(), painel = r === 'painel', conta = r === 'conta';
    $('viewBook').hidden = painel || conta; $('viewPainel').hidden = !painel; $('viewConta').hidden = !conta;
    $('hTitle').innerHTML = painel ? 'Painel da <span>barbearia</span>' : conta ? 'Meus <span>horários</span>' : 'Marque seu <span>horário</span>';
    $('hSub').textContent = painel ? 'Agenda real do dia · cancele para liberar o horário na hora'
      : conta ? 'Seus agendamentos na Barbearia Navalha' : 'Seg a Sáb · 09:00 às 18:00 · Escolha o serviço e o seu barbeiro';
    renderTopo();
    if (painel) iniciarPainel();
    else {
      clearInterval(pTimer);
      if (conta) carregarConta(); else if (state.date && state.pro) carregarOcupados(true);
    }
  }
  window.addEventListener('hashchange', rota);

  renderAll();
  (async function iniciar() {
    if (sb) {
      try { const { data } = await sb.auth.getSession(); user = data && data.session ? data.session.user : null; } catch (e) { user = null; }
      sb.auth.onAuthStateChange((ev, session) => {
        const novo = session ? session.user : null, mudou = (novo && novo.id) !== (user && user.id);
        user = novo;
        setTimeout(() => { aplicarUsuario(); renderTopo(); if (mudou && rotaAtual() === 'conta') carregarConta(); }, 0);   // sem await de chamadas ao Supabase aqui dentro
      });
    }
    aplicarUsuario(); rota();
  })();
})();
