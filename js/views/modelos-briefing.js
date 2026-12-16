// Modelos de briefing: os questionários que viram link para o cliente.
// Quem edita projetos cria, muda e duplica; quem apaga projetos apaga.
// Mudar um modelo vale para os próximos links; os já gerados não mudam.
import { pode } from '../permissoes.js';
import { esc, $, $$, dataCurta, avisar } from '../util.js';
import { abrirEditorBriefing, contarPerguntas } from './briefing-editor.js';

export const ordenarModelos = (lista) => [...lista].sort((a, b) => (a.ordem ?? 0) - (b.ordem ?? 0) || a.titulo.localeCompare(b.titulo));

export async function render(el, ctx) {
  const s = ctx.estado.sessao;
  const db = ctx.db();
  const modelos = ordenarModelos(await db.listar('briefing_modelos'));
  const podeEditar = pode(s, 'projetos', 'editar');
  const podeApagar = pode(s, 'projetos', 'apagar');

  el.innerHTML = `
    <div class="cabecalho"><div><div class="sobre">Projetos</div><h1>Modelos de briefing</h1></div>
      ${podeEditar ? '<button class="botao primario" id="novo-modelo">+ Novo modelo</button>' : ''}</div>
    <p class="mudo">Os questionários que o cliente responde pelo link. Mude perguntas, crie modelos novos ou duplique um para adaptar. Mudar um modelo vale para os próximos links; os que já foram gerados não mudam (para ajustar um link que o cliente ainda não respondeu, use "Editar perguntas" na janela do projeto).</p>
    <div class="painel"><table class="tabela modelos-briefing"><thead><tr><th>Modelo</th><th>Perguntas</th><th>Situação</th><th>Atualizado</th>${podeEditar ? '<th></th>' : ''}</tr></thead><tbody>
      ${modelos.map((m) => `<tr class="clicavel ${m.ativo ? '' : 'inativo'}" data-id="${esc(m.id)}">
        <td><b>${esc(m.titulo)}</b></td>
        <td>${m.secoes.length} ${m.secoes.length === 1 ? 'seção' : 'seções'} · ${contarPerguntas(m.secoes)} perguntas</td>
        <td>${m.ativo ? '<span class="etiqueta">Na lista</span>' : '<span class="etiqueta">Fora da lista</span>'}</td>
        <td class="fraco">${dataCurta(m.atualizado_em ?? m.criado_em)}</td>
        ${podeEditar ? '<td style="text-align:right"><button class="botao pequeno sutil" data-duplicar>Duplicar</button></td>' : ''}</tr>`).join('')
        || `<tr><td colspan="5"><div class="vazio">Nenhum modelo ainda.${podeEditar ? ' Clique em "+ Novo modelo".' : ''}</div></td></tr>`}
    </tbody></table></div>`;

  const redesenhar = () => render(el, ctx);
  const proximaOrdem = () => Math.max(0, ...modelos.map((m) => m.ordem ?? 0)) + 10;

  const abrir = (modelo, copia = false) => {
    const novo = !modelo || copia;
    abrirEditorBriefing({
      janela: novo ? (copia ? 'Duplicar modelo de briefing' : 'Novo modelo de briefing') : esc(modelo.titulo),
      dados: modelo ? { ...modelo, titulo: copia ? `${modelo.titulo} (cópia)` : modelo.titulo } : { titulo: '', descricao: '', secoes: [], ativo: true },
      mostrarAtivo: true,
      podeSalvar: podeEditar,
      rodapeExtra: !novo && podeApagar ? '<button class="botao perigo" id="apagar-modelo">Apagar</button>' : '',
      salvar: async (dados) => {
        if (novo) await db.inserir('briefing_modelos', { ...dados, ordem: proximaOrdem() });
        else await db.atualizar('briefing_modelos', modelo.id, dados);
        avisar(novo ? 'Modelo criado' : 'Modelo salvo');
        await redesenhar();
      },
      aoAbrir: ({ el: janela, fechar, erro }) => {
        $('#apagar-modelo', janela)?.addEventListener('click', async (e) => {
          if (e.target.dataset.confirmar !== 'sim') { e.target.dataset.confirmar = 'sim'; e.target.textContent = 'Clique de novo para apagar'; return; }
          try { await db.apagar('briefing_modelos', modelo.id); fechar(); avisar('Modelo apagado'); await redesenhar(); } catch (err) { erro.textContent = err.message; }
        });
      },
    });
  };

  $('#novo-modelo', el)?.addEventListener('click', () => abrir(null));
  $$('tr[data-id]', el).forEach((tr) => tr.addEventListener('click', (e) => {
    const modelo = modelos.find((m) => m.id === tr.dataset.id);
    abrir(modelo, !!e.target.closest('[data-duplicar]'));
  }));
}
