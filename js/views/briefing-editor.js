// Editor de perguntas de briefing: usado pela tela "Modelos de briefing" e
// pelo botão "Editar perguntas" de um link que o cliente ainda não
// respondeu. Monta seções e perguntas (texto curto, parágrafo, data,
// escala de 1 a 5, escolha única e múltipla escolha). Quem confere de
// verdade é o banco (briefing_secoes_ok no schema.sql).
import { esc, $ } from '../util.js';
import { abrirModal } from './modal.js';

export const TIPOS_PERGUNTA = [
  { chave: 'texto_curto', nome: 'Resposta curta' },
  { chave: 'paragrafo', nome: 'Parágrafo' },
  { chave: 'escolha_unica', nome: 'Escolha única' },
  { chave: 'multipla_escolha', nome: 'Múltipla escolha' },
  { chave: 'escala_1_5', nome: 'Escala de 1 a 5' },
  { chave: 'data', nome: 'Data' },
];
const comOpcoes = (tipo) => tipo === 'escolha_unica' || tipo === 'multipla_escolha';

export const contarPerguntas = (secoes) => (secoes ?? []).reduce((n, s) => n + (s.perguntas?.length ?? 0), 0);

// Código novo da pergunta (vira o nome da resposta). Nunca repete os que já existem.
function novoCodigo(usados) {
  let id;
  do { id = `p${Array.from(crypto.getRandomValues(new Uint8Array(4)), (b) => b.toString(16).padStart(2, '0')).join('')}`; } while (usados.has(id));
  usados.add(id);
  return id;
}

// Cópia limpa das perguntas, no formato que o link e o banco usam.
export function limparSecoes(secoes) {
  return secoes.map((s) => ({
    titulo: s.titulo.trim(),
    ajuda: s.ajuda?.trim() ? s.ajuda.trim() : null,
    perguntas: s.perguntas.map((q) => {
      const p = { id: q.id, tipo: q.tipo, pergunta: q.pergunta.trim() };
      if (q.obrigatoria) p.obrigatoria = true;
      if (comOpcoes(q.tipo)) {
        p.opcoes = (q.opcoes ?? []).map((o) => o.trim()).filter(Boolean);
        if (q.permite_outro) p.permite_outro = true;
      }
      if (q.tipo === 'escala_1_5') p.rotulos = [(q.rotulos?.[0] ?? '').trim(), (q.rotulos?.[1] ?? '').trim()];
      return p;
    }),
  }));
}

// Confere antes de mandar para o banco, com mensagem que diz onde está o erro.
export function conferirSecoes(secoes) {
  if (!secoes.length) return 'Acrescente pelo menos uma seção com uma pergunta.';
  if (!contarPerguntas(secoes)) return 'Acrescente pelo menos uma pergunta.';
  for (const [i, s] of secoes.entries()) {
    for (const [j, q] of s.perguntas.entries()) {
      const onde = `Seção ${i + 1}, pergunta ${j + 1}`;
      if (!q.pergunta) return `${onde}: escreva a pergunta.`;
      if (q.pergunta.length > 1000) return `${onde}: pergunta grande demais (até mil letras).`;
      if (comOpcoes(q.tipo) && !q.opcoes.length) return `${onde}: escreva as opções, uma por linha.`;
      if (comOpcoes(q.tipo) && q.opcoes.length > 30) return `${onde}: no máximo 30 opções.`;
      if ((q.opcoes ?? []).some((o) => o.length > 500)) return `${onde}: opção grande demais (até 500 letras).`;
    }
  }
  if (contarPerguntas(secoes) > 400) return 'No máximo 400 perguntas por briefing.';
  return '';
}

// Abre o editor. "dados" = { titulo, descricao, secoes, ativo? }.
// "salvar(dados)" grava e devolve uma promessa; "extra" vai no rodapé (ex.: Apagar).
export function abrirEditorBriefing({ janela, dados, aviso = '', mostrarAtivo = false, podeSalvar = true, salvar, rodapeExtra = '', aoAbrir }) {
  const usados = new Set();
  const secoes = structuredClone(dados.secoes ?? []).map((s) => ({
    titulo: s.titulo ?? '', ajuda: s.ajuda ?? '',
    perguntas: (s.perguntas ?? []).map((q) => { usados.add(q.id); return { ...q, opcoes: q.opcoes ?? [], rotulos: q.rotulos ?? ['', ''] }; }),
  }));
  const novaPergunta = () => ({ id: novoCodigo(usados), tipo: 'texto_curto', pergunta: '', obrigatoria: false, opcoes: [], rotulos: ['', ''] });
  if (!secoes.length) secoes.push({ titulo: '', ajuda: '', perguntas: [novaPergunta()] });
  const dis = podeSalvar ? '' : 'disabled';

  const { el, fechar } = abrirModal({
    titulo: janela,
    largo: true,
    corpo: `${aviso ? `<div class="alerta-briefing">${aviso}</div>` : ''}
      <div class="grade-campos">
        <div class="campo inteiro"><label>Título (o cliente vê no topo)</label><input type="text" id="ed-titulo" maxlength="200" value="${esc(dados.titulo ?? '')}" ${dis}></div>
        <div class="campo inteiro"><label>Apresentação (texto logo abaixo do título)</label><textarea id="ed-descricao" maxlength="5000" rows="4" ${dis}>${esc(dados.descricao ?? '')}</textarea></div>
        ${mostrarAtivo ? `<div class="campo inteiro"><label class="marcar"><input type="checkbox" id="ed-ativo" ${dados.ativo !== false ? 'checked' : ''} ${dis}> Aparece na lista ao gerar link de briefing</label></div>` : ''}
      </div>
      <div class="ed-resumo fraco" id="ed-resumo"></div>
      <div id="ed-secoes"></div>
      ${podeSalvar ? '<button type="button" class="botao" data-acao="mais-secao">+ Seção</button>' : ''}
      <div class="erro" id="erro-editor"></div>`,
    rodape: `${rodapeExtra}<span class="espaco"></span>${podeSalvar ? '<button class="botao primario" id="salvar-editor">Salvar</button>' : ''}`,
  });
  const caixa = $('#ed-secoes', el);
  const erro = $('#erro-editor', el);

  const botoes = (tipo, i, j) => (podeSalvar ? `<span class="ed-botoes">
      <button type="button" class="botao pequeno sutil" data-acao="subir-${tipo}" data-s="${i}" ${j !== undefined ? `data-q="${j}"` : ''} title="Subir" aria-label="Subir">↑</button>
      <button type="button" class="botao pequeno sutil" data-acao="descer-${tipo}" data-s="${i}" ${j !== undefined ? `data-q="${j}"` : ''} title="Descer" aria-label="Descer">↓</button>
      <button type="button" class="botao pequeno sutil perigo" data-acao="tirar-${tipo}" data-s="${i}" ${j !== undefined ? `data-q="${j}"` : ''} title="Tirar" aria-label="Tirar">✕</button></span>` : '');

  const pergunta = (q, i, j) => `<div class="ed-pergunta" data-s="${i}" data-q="${j}">
      <div class="ed-linha">
        <span class="ed-numero">${j + 1}</span>
        <textarea class="ed-texto" data-campo="pergunta" rows="1" maxlength="1000" placeholder="Escreva a pergunta" ${dis}>${esc(q.pergunta)}</textarea>
        <select data-campo="tipo" aria-label="Tipo de resposta" ${dis}>${TIPOS_PERGUNTA.map((t) => `<option value="${t.chave}" ${t.chave === q.tipo ? 'selected' : ''}>${t.nome}</option>`).join('')}</select>
        <label class="marcar"><input type="checkbox" data-campo="obrigatoria" ${q.obrigatoria ? 'checked' : ''} ${dis}> Obrigatória</label>
        ${botoes('pergunta', i, j)}
      </div>
      ${comOpcoes(q.tipo) ? `<div class="ed-extra">
        <textarea data-campo="opcoes" rows="${Math.max(2, q.opcoes.length)}" placeholder="Opções, uma por linha" aria-label="Opções, uma por linha" ${dis}>${esc(q.opcoes.join('\n'))}</textarea>
        <label class="marcar"><input type="checkbox" data-campo="permite_outro" ${q.permite_outro ? 'checked' : ''} ${dis}> Tem a opção "Outro" com campo para escrever</label></div>` : ''}
      ${q.tipo === 'escala_1_5' ? `<div class="ed-extra ed-rotulos">
        <input type="text" data-campo="rotulo0" maxlength="500" placeholder="Rótulo do 1 (ex.: Nada)" value="${esc(q.rotulos[0] ?? '')}" ${dis}>
        <input type="text" data-campo="rotulo1" maxlength="500" placeholder="Rótulo do 5 (ex.: Muito)" value="${esc(q.rotulos[1] ?? '')}" ${dis}></div>` : ''}
    </div>`;

  function desenhar() {
    caixa.innerHTML = secoes.map((s, i) => `<section class="ed-secao" data-s="${i}">
        <div class="ed-linha ed-topo-secao"><span class="sobre">Seção ${i + 1}</span>${botoes('secao', i)}</div>
        <input type="text" class="ed-titulo-secao" data-campo="titulo" maxlength="300" placeholder="Título da seção" value="${esc(s.titulo)}" ${dis}>
        <textarea data-campo="ajuda" rows="2" maxlength="3000" placeholder="Texto de ajuda da seção (opcional)" ${dis}>${esc(s.ajuda ?? '')}</textarea>
        <div class="ed-perguntas">${s.perguntas.map((q, j) => pergunta(q, i, j)).join('') || '<span class="fraco">Nenhuma pergunta nesta seção.</span>'}</div>
        ${podeSalvar ? `<button type="button" class="botao pequeno" data-acao="mais-pergunta" data-s="${i}">+ Pergunta</button>` : ''}
      </section>`).join('');
    resumo();
  }
  const resumo = () => {
    const n = contarPerguntas(secoes);
    $('#ed-resumo', el).textContent = `${secoes.length} ${secoes.length === 1 ? 'seção' : 'seções'} · ${n} ${n === 1 ? 'pergunta' : 'perguntas'}`;
  };

  // Digitar atualiza a lista na hora; trocar o tipo redesenha a pergunta.
  el.addEventListener('input', (e) => {
    const campo = e.target.dataset.campo;
    if (!campo) return;
    const sec = secoes[e.target.closest('[data-s]')?.dataset.s];
    const qEl = e.target.closest('.ed-pergunta');
    if (!qEl) { if (sec && (campo === 'titulo' || campo === 'ajuda')) sec[campo] = e.target.value; return; }
    const q = sec.perguntas[qEl.dataset.q];
    if (campo === 'pergunta') q.pergunta = e.target.value;
    else if (campo === 'opcoes') q.opcoes = e.target.value.split('\n');
    else if (campo === 'rotulo0') q.rotulos[0] = e.target.value;
    else if (campo === 'rotulo1') q.rotulos[1] = e.target.value;
  });
  el.addEventListener('change', (e) => {
    const campo = e.target.dataset.campo;
    const qEl = e.target.closest('.ed-pergunta');
    if (!qEl || !['tipo', 'obrigatoria', 'permite_outro'].includes(campo)) return;
    const q = secoes[qEl.dataset.s].perguntas[qEl.dataset.q];
    if (campo === 'tipo') { q.tipo = e.target.value; desenhar(); $(`.ed-pergunta[data-s="${qEl.dataset.s}"][data-q="${qEl.dataset.q}"] [data-campo=${comOpcoes(q.tipo) ? 'opcoes' : 'tipo'}]`, el)?.focus(); } else q[campo] = e.target.checked;
  });
  const trocar = (lista, a, b) => { if (b < 0 || b >= lista.length) return; [lista[a], lista[b]] = [lista[b], lista[a]]; };
  el.addEventListener('click', (e) => {
    const b = e.target.closest('[data-acao]');
    if (!b) return;
    const i = Number(b.dataset.s);
    const j = Number(b.dataset.q);
    switch (b.dataset.acao) {
      case 'mais-secao': secoes.push({ titulo: '', ajuda: '', perguntas: [novaPergunta()] }); break;
      case 'mais-pergunta': secoes[i].perguntas.push(novaPergunta()); break;
      case 'subir-secao': trocar(secoes, i, i - 1); break;
      case 'descer-secao': trocar(secoes, i, i + 1); break;
      case 'tirar-secao':
        if (secoes[i].perguntas.some((q) => q.pergunta.trim()) && b.dataset.confirmar !== 'sim') { b.dataset.confirmar = 'sim'; b.textContent = 'Tirar seção?'; return; }
        secoes.splice(i, 1); break;
      case 'subir-pergunta': trocar(secoes[i].perguntas, j, j - 1); break;
      case 'descer-pergunta': trocar(secoes[i].perguntas, j, j + 1); break;
      case 'tirar-pergunta': secoes[i].perguntas.splice(j, 1); break;
      default: return;
    }
    desenhar();
    if (b.dataset.acao === 'mais-secao') $(`.ed-secao[data-s="${secoes.length - 1}"] .ed-titulo-secao`, el)?.focus();
    if (b.dataset.acao === 'mais-pergunta') $(`.ed-pergunta[data-s="${i}"][data-q="${secoes[i].perguntas.length - 1}"] .ed-texto`, el)?.focus();
  });

  $('#salvar-editor', el)?.addEventListener('click', async (e) => {
    erro.textContent = '';
    const titulo = $('#ed-titulo', el).value.trim();
    if (!titulo) { erro.textContent = 'Escreva o título do briefing.'; $('#ed-titulo', el).focus(); return; }
    const limpas = limparSecoes(secoes);
    const problema = conferirSecoes(limpas);
    if (problema) { erro.textContent = problema; return; }
    const botao = e.target;
    botao.disabled = true;
    try {
      await salvar({ titulo, descricao: $('#ed-descricao', el).value.trim(), secoes: limpas, ...(mostrarAtivo ? { ativo: $('#ed-ativo', el).checked } : {}) });
      fechar();
    } catch (err) { erro.textContent = err.message; botao.disabled = false; }
  });

  desenhar();
  aoAbrir?.({ el, fechar, erro });
  return { el, fechar };
}
