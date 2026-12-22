import { auth, db } from "./firebase-config.js";
import { onAuthStateChanged, signOut } from "https://www.gstatic.com/firebasejs/11.0.1/firebase-auth.js";
import {
  doc,
  getDoc,
  runTransaction,
  increment,
  serverTimestamp
} from "https://www.gstatic.com/firebasejs/11.0.1/firebase-firestore.js";

// Elementos da interface
const elLoading = document.getElementById("loading-state");
const elError = document.getElementById("error-state");
const elErrorMsg = document.getElementById("error-message");
const elApp = document.getElementById("app-state");

const elUserInfo = document.getElementById("user-info");
const elBallotStatus = document.getElementById("ballot-status");

// Wizard
const elWizard = document.getElementById("wizard-panel");
const elPhaseBadge = document.getElementById("phase-badge");
const elProgressText = document.getElementById("progress-text");
const elProgressPercent = document.getElementById("progress-percent");
const elProgressFill = document.getElementById("progress-fill");
const elAutosaveBar = document.getElementById("autosave-bar");
const elAutosaveText = document.getElementById("autosave-text");
const btnRetryAutosave = document.getElementById("btn-retry-autosave");
const elCategoryTitle = document.getElementById("category-title");
const elCategoryDesc = document.getElementById("category-desc");
const elNomineesGrid = document.getElementById("nominees-grid");
const elFeedback = document.getElementById("feedback-msg");

const btnPrev = document.getElementById("btn-prev");
const btnNext = document.getElementById("btn-next");
const btnSubmit = document.getElementById("btn-submit");
const elWizardSecondaryLinks = document.getElementById("wizard-secondary-links");
const btnClearAnswer = document.getElementById("btn-clear-answer");
const btnFinishEarly = document.getElementById("btn-finish-early");

// Tela intermediária (checkpoint pós-principais)
const elCheckpoint = document.getElementById("checkpoint-state");
const elCheckpointTitle = document.getElementById("checkpoint-title");
const elCheckpointSubtitle = document.getElementById("checkpoint-subtitle");
const elCheckpointStats = document.getElementById("checkpoint-stats");
const btnGoSecondary = document.getElementById("btn-go-secondary");
const btnCheckpointSummary = document.getElementById("btn-checkpoint-summary");
const btnEditPrimary = document.getElementById("btn-edit-primary");

// Resumo final
const elSuccess = document.getElementById("success-state");
const elSuccessTitle = document.getElementById("success-title");
const elSuccessSubtitle = document.getElementById("success-subtitle");
const elSummaryAutosaveWarning = document.getElementById("summary-autosave-warning");
const elSummaryAutosaveWarningText = document.getElementById("summary-autosave-warning-text");
const btnSummaryRetrySave = document.getElementById("btn-summary-retry-save");
const elSummaryPrimaryCount = document.getElementById("summary-primary-count");
const elSummaryPrimaryList = document.getElementById("summary-primary-list");
const elSummarySecondarySection = document.getElementById("summary-secondary-section");
const elSummarySecondaryCount = document.getElementById("summary-secondary-count");
const elSummarySecondaryList = document.getElementById("summary-secondary-list");
const btnSummaryMissingSecondary = document.getElementById("btn-summary-missing-secondary");
const btnEditBallotPrimary = document.getElementById("btn-edit-ballot-primary");
const btnEditBallotSecondary = document.getElementById("btn-edit-ballot-secondary");

// Botões globais
const btnRetry = document.getElementById("btn-retry");
const btnErrorLogout = document.getElementById("btn-error-logout");
const btnLogout = document.getElementById("btn-logout");
const btnSuccessLogout = document.getElementById("btn-success-logout");

// Estado local
let usuarioAtual = null;
let todasCategorias = [];
let categoriasObrigatorias = [];
let categoriasSecundarias = [];
let respostas = {};
let faseAtual = "obrigatorias"; // "obrigatorias" | "secundarias"
let indiceAtual = 0;
let jaVotou = false;
let ultimaAtualizacao = null;
let redirecionando = false;
let inicializado = false;
let authRespondido = false;

// Estado de salvamento automático (fase secundária)
let filaSalvamento = Promise.resolve();
let salvamentosPendentes = 0;
let ultimoHorarioSalvo = "";
const errosPorCategoria = new Map(); // catId -> { indicadoId, error }

const authTimeout = setTimeout(() => {
  if (!authRespondido) {
    mostrarErro("A verificação da sua sessão demorou mais que o normal. Recarregue a página ou volte para a capa.");
  }
}, 10000);

function irParaCapa() {
  if (redirecionando) return;
  redirecionando = true;
  window.location.replace("./index.html");
}

function mostrarTela(tela) {
  elLoading.hidden = tela !== "loading";
  elError.hidden = tela !== "error";
  elApp.hidden = tela !== "app";
}

function mostrarPainel(painel) {
  elWizard.hidden = painel !== "wizard";
  elCheckpoint.hidden = painel !== "checkpoint";
  elSuccess.hidden = painel !== "success";
}

function mostrarErro(mensagem) {
  elErrorMsg.textContent = mensagem;
  mostrarTela("error");
}

function exibirFeedback(mensagem) {
  if (!mensagem) {
    elFeedback.hidden = true;
    elFeedback.textContent = "";
    return;
  }
  elFeedback.textContent = mensagem;
  elFeedback.hidden = false;
}

function obterListaFase() {
  return faseAtual === "secundarias" ? categoriasSecundarias : categoriasObrigatorias;
}

function formatarData(valor) {
  if (!valor) return "";
  const data = typeof valor.toDate === "function" ? valor.toDate() : valor;
  if (!(data instanceof Date) || Number.isNaN(data.getTime())) return "";
  return data.toLocaleString("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit"
  });
}

function formatarHora(data) {
  return data.toLocaleTimeString("pt-BR", {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit"
  });
}

function contarRespondidas(lista) {
  return lista.filter((cat) => Boolean(respostas[cat.id])).length;
}

function atualizarStatusCedula() {
  if (jaVotou) {
    elBallotStatus.classList.add("is-edit");
    const quando = formatarData(ultimaAtualizacao);
    const obrigResp = contarRespondidas(categoriasObrigatorias);
    const obrigTotal = categoriasObrigatorias.length;
    const base = quando
      ? `Seu voto principal está registrado (última atualização em ${quando}).`
      : "Seu voto principal está registrado.";

    if (obrigResp < obrigTotal) {
      elBallotStatus.classList.remove("is-edit");
      const faltam = obrigTotal - obrigResp;
      elBallotStatus.textContent = `Falta responder ${faltam} categoria(s) principal(is) para atualizar seu voto.`;
    } else if (categoriasSecundarias.length > 0) {
      const secResp = contarRespondidas(categoriasSecundarias);
      elBallotStatus.textContent = `${base} Secundárias respondidas: ${secResp} de ${categoriasSecundarias.length}.`;
    } else {
      elBallotStatus.textContent = `${base} Se quiser, você pode revisar ou alterar suas escolhas.`;
    }
  } else {
    elBallotStatus.classList.remove("is-edit");
    if (categoriasSecundarias.length > 0) {
      elBallotStatus.textContent =
        `Responda as ${categoriasObrigatorias.length} categorias principais para registrar seu voto. Depois você poderá votar nas ${categoriasSecundarias.length} categorias secundárias opcionais.`;
    } else {
      elBallotStatus.textContent = "Escolha suas opções nas categorias abaixo e confirme para registrar seu voto.";
    }
  }
}

function atualizarBarraAutosave() {
  if (faseAtual !== "secundarias") {
    elAutosaveBar.hidden = true;
    return;
  }

  elAutosaveBar.hidden = false;
  elAutosaveBar.classList.remove("is-idle", "is-saving", "is-saved", "is-error");

  if (salvamentosPendentes > 0) {
    elAutosaveBar.classList.add("is-saving");
    elAutosaveText.textContent = "Salvando automaticamente...";
    btnRetryAutosave.hidden = true;
    return;
  }

  if (errosPorCategoria.size > 0) {
    const primeiroErro = errosPorCategoria.values().next().value;
    const codigo = primeiroErro && primeiroErro.error && primeiroErro.error.code
      ? ` [${primeiroErro.error.code}]`
      : "";
    elAutosaveBar.classList.add("is-error");
    elAutosaveText.textContent =
      `Não foi possível salvar ${errosPorCategoria.size} alteração(ões)${codigo}. Verifique sua conexão.`;
    btnRetryAutosave.hidden = false;
    return;
  }

  btnRetryAutosave.hidden = true;
  if (ultimoHorarioSalvo) {
    elAutosaveBar.classList.add("is-saved");
    elAutosaveText.textContent = `Salvo automaticamente às ${ultimoHorarioSalvo}.`;
  } else {
    elAutosaveBar.classList.add("is-idle");
    elAutosaveText.textContent = "Cada escolha é salva automaticamente. Você pode pular qualquer categoria secundária.";
  }
}

function atualizarAvisoResumo() {
  if (errosPorCategoria.size === 0) {
    elSummaryAutosaveWarning.hidden = true;
    return;
  }

  const primeiroErro = errosPorCategoria.values().next().value;
  const codigo = primeiroErro && primeiroErro.error && primeiroErro.error.code
    ? ` [${primeiroErro.error.code}]`
    : "";
  elSummaryAutosaveWarning.hidden = false;
  elSummaryAutosaveWarningText.textContent =
    `Atenção: ${errosPorCategoria.size} alteração(ões) nas categorias secundárias ainda não foram salvas${codigo}.`;
}

function obterIniciais(nome) {
  const partes = (nome || "?").trim().split(/\s+/).filter(Boolean);
  if (partes.length === 0) return "?";
  if (partes.length === 1) return partes[0].slice(0, 2).toUpperCase();
  return (partes[0][0] + partes[partes.length - 1][0]).toUpperCase();
}

function criarFallbackMidia(nome) {
  const span = document.createElement("span");
  span.className = "nominee-fallback";
  span.textContent = obterIniciais(nome);
  return span;
}

function atualizarProgresso() {
  const lista = obterListaFase();
  const total = lista.length;
  const respondidas = contarRespondidas(lista);
  const pct = total > 0 ? Math.round((respondidas / total) * 100) : 0;

  if (faseAtual === "secundarias") {
    elPhaseBadge.textContent = "Categorias Secundárias (opcionais)";
    elPhaseBadge.classList.remove("is-primary");
    elPhaseBadge.classList.add("is-secondary");
    elProgressText.textContent = `Secundária ${indiceAtual + 1} de ${total}`;
    elProgressPercent.textContent = `${respondidas} de ${total} respondidas`;
    elProgressFill.classList.add("is-secondary");
  } else {
    elPhaseBadge.textContent = "Categorias Principais (obrigatórias)";
    elPhaseBadge.classList.remove("is-secondary");
    elPhaseBadge.classList.add("is-primary");
    elProgressText.textContent = `Categoria ${indiceAtual + 1} de ${total}`;
    elProgressPercent.textContent = `${pct}% respondido`;
    elProgressFill.classList.remove("is-secondary");
  }

  elProgressFill.style.width = `${pct}%`;
}

function renderizarCategoria() {
  const lista = obterListaFase();
  const categoria = lista[indiceAtual];
  if (!categoria) return;

  exibirFeedback("");
  atualizarProgresso();
  atualizarBarraAutosave();

  elCategoryTitle.textContent = categoria.nome;
  if (categoria.descricao) {
    elCategoryDesc.textContent = categoria.descricao;
    elCategoryDesc.hidden = false;
  } else {
    elCategoryDesc.hidden = true;
    elCategoryDesc.textContent = "";
  }

  elNomineesGrid.replaceChildren();
  const escolhidoId = respostas[categoria.id] || null;

  categoria.indicados.forEach((indicado) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "nominee-card";
    const selecionado = indicado.id === escolhidoId;
    if (selecionado) btn.classList.add("is-selected");
    btn.setAttribute("aria-pressed", String(selecionado));

    const badge = document.createElement("span");
    badge.className = "nominee-badge";
    badge.setAttribute("aria-hidden", "true");
    badge.textContent = "✓";

    const media = document.createElement("div");
    media.className = "nominee-media";

    if (indicado.foto && typeof indicado.foto === "string" && indicado.foto.trim() !== "") {
      const img = document.createElement("img");
      img.className = "nominee-img";
      img.src = indicado.foto;
      img.alt = indicado.nome;
      img.loading = "lazy";
      img.addEventListener("error", () => {
        media.replaceChildren(criarFallbackMidia(indicado.nome));
      });
      media.appendChild(img);
    } else {
      media.appendChild(criarFallbackMidia(indicado.nome));
    }

    const body = document.createElement("div");
    body.className = "nominee-body";

    const nomeEl = document.createElement("span");
    nomeEl.className = "nominee-name";
    nomeEl.textContent = indicado.nome;
    body.appendChild(nomeEl);

    if (indicado.legenda) {
      const legendaEl = document.createElement("span");
      legendaEl.className = "nominee-caption";
      legendaEl.textContent = indicado.legenda;
      body.appendChild(legendaEl);
    }

    btn.appendChild(badge);
    btn.appendChild(media);
    btn.appendChild(body);

    btn.addEventListener("click", () => {
      respostas[categoria.id] = indicado.id;
      if (faseAtual === "secundarias") {
        enfileirarSalvamentoSecundaria(categoria.id, indicado.id);
      }
      renderizarCategoria();
    });

    elNomineesGrid.appendChild(btn);
  });

  const ehPrimeira = indiceAtual === 0;
  const ehUltima = indiceAtual === lista.length - 1;
  const temResposta = Boolean(respostas[categoria.id]);

  if (faseAtual === "obrigatorias") {
    btnPrev.hidden = ehPrimeira;
    btnPrev.textContent = "Anterior";
    btnNext.hidden = ehUltima;
    btnNext.textContent = "Próxima";
    btnNext.classList.remove("vote-btn-ghost");
    btnNext.classList.add("vote-btn-primary");
    btnSubmit.hidden = !ehUltima;
    btnSubmit.textContent = jaVotou ? "Salvar alterações principais" : "Confirmar votos principais";

    elWizardSecondaryLinks.hidden = true;
    btnClearAnswer.hidden = true;
    btnFinishEarly.hidden = true;
  } else {
    btnPrev.hidden = false;
    btnPrev.textContent = ehPrimeira ? "Voltar" : "Anterior";

    btnNext.hidden = ehUltima;
    if (temResposta) {
      btnNext.textContent = "Próxima";
      btnNext.classList.remove("vote-btn-ghost");
      btnNext.classList.add("vote-btn-primary");
    } else {
      btnNext.textContent = "Pular";
      btnNext.classList.remove("vote-btn-primary");
      btnNext.classList.add("vote-btn-ghost");
    }

    btnSubmit.hidden = !ehUltima;
    btnSubmit.textContent = temResposta ? "Ver resumo final" : "Pular e ver resumo";

    btnClearAnswer.hidden = !temResposta;
    btnFinishEarly.hidden = ehUltima;
    elWizardSecondaryLinks.hidden = btnClearAnswer.hidden && btnFinishEarly.hidden;
  }
}

function enfileirarSalvamentoSecundaria(catId, indicadoId) {
  if (!jaVotou || !usuarioAtual) return;

  salvamentosPendentes += 1;
  atualizarBarraAutosave();

  const votoRef = doc(db, "votos", usuarioAtual.uid);
  const nomeUsuario = usuarioAtual.displayName || "";
  const emailUsuario = usuarioAtual.email || "";

  filaSalvamento = filaSalvamento
    .then(async () => {
      await runTransaction(db, async (transaction) => {
        const votoSnap = await transaction.get(votoRef);
        if (!votoSnap.exists()) {
          throw new Error("Voto principal não encontrado. Conclua as categorias obrigatórias primeiro.");
        }

        const dadosAntigos = votoSnap.data() || {};
        const respostasMescladas = { ...(dadosAntigos.respostas || {}) };

        if (indicadoId === null) {
          delete respostasMescladas[catId];
        } else {
          respostasMescladas[catId] = indicadoId;
        }

        transaction.update(votoRef, {
          nome: nomeUsuario,
          email: emailUsuario,
          respostas: respostasMescladas,
          atualizadoEm: serverTimestamp()
        });
      });

      errosPorCategoria.delete(catId);
      ultimaAtualizacao = new Date();
      ultimoHorarioSalvo = formatarHora(ultimaAtualizacao);
      atualizarStatusCedula();
    })
    .catch((error) => {
      console.error(`Erro no salvamento automático (${catId}):`, error.code, error.message, error);
      errosPorCategoria.set(catId, { indicadoId, error });
    })
    .finally(() => {
      salvamentosPendentes = Math.max(0, salvamentosPendentes - 1);
      atualizarBarraAutosave();
      if (!elSuccess.hidden) {
        atualizarAvisoResumo();
      }
    });
}

function reenviarErrosAutosave() {
  if (errosPorCategoria.size === 0) return;
  const pendentes = Array.from(errosPorCategoria.entries());
  pendentes.forEach(([catId, info]) => {
    enfileirarSalvamentoSecundaria(catId, info.indicadoId);
  });
}

function mostrarCheckpoint(modo) {
  // modo: "primeiro" | "atualizado" | "retorno"
  atualizarStatusCedula();

  const totalSec = categoriasSecundarias.length;
  const respSec = contarRespondidas(categoriasSecundarias);
  const faltamSec = totalSec - respSec;
  const totalObrig = categoriasObrigatorias.length;

  if (modo === "primeiro") {
    elCheckpointTitle.textContent = "Votos principais registrados!";
    elCheckpointSubtitle.textContent =
      `Você concluiu as ${totalObrig} categorias obrigatórias e seu voto já entrou na contagem. ` +
      `Ainda existem ${totalSec} categorias secundárias opcionais para votar — você pode pular qualquer uma e cada escolha é salva automaticamente.`;
  } else if (modo === "atualizado") {
    elCheckpointTitle.textContent = "Votos principais atualizados!";
    elCheckpointSubtitle.textContent =
      faltamSec > 0
        ? `Suas alterações nas ${totalObrig} categorias principais foram salvas sem duplicar o contador. ` +
          `Ainda faltam ${faltamSec} de ${totalSec} categorias secundárias opcionais (salvas automaticamente ao clicar).`
        : `Suas alterações nas ${totalObrig} categorias principais foram salvas sem duplicar o contador. ` +
          `Você também já respondeu todas as ${totalSec} categorias secundárias.`;
  } else {
    elCheckpointTitle.textContent = "Você já concluiu as principais!";
    elCheckpointSubtitle.textContent =
      faltamSec > 0
        ? `As ${totalObrig} categorias obrigatórias já estão salvas. ` +
          `Existem ${totalSec} categorias secundárias opcionais (${respSec} já respondida(s), faltam ${faltamSec}) com salvamento automático.`
        : `Você já respondeu todas as ${totalObrig} categorias principais e todas as ${totalSec} secundárias! ` +
          `Você pode revisar ou alterar suas escolhas quando quiser.`;
  }

  elCheckpointStats.textContent =
    `Principais: ${contarRespondidas(categoriasObrigatorias)}/${totalObrig} • ` +
    `Secundárias: ${respSec}/${totalSec}`;

  if (respSec === 0) {
    btnGoSecondary.textContent = "Responder categorias secundárias";
  } else if (faltamSec > 0) {
    btnGoSecondary.textContent = `Continuar secundárias (${faltamSec} restante${faltamSec === 1 ? "" : "s"})`;
  } else {
    btnGoSecondary.textContent = "Revisar categorias secundárias";
  }

  btnGoSecondary.hidden = totalSec === 0;
  mostrarPainel("checkpoint");
}

function preencherListaResumo(listaCategorias, ulEl) {
  ulEl.replaceChildren();
  listaCategorias.forEach((cat) => {
    const idEscolhido = respostas[cat.id];
    const indicado = cat.indicados.find((i) => i.id === idEscolhido);

    const li = document.createElement("li");
    li.className = "summary-item";

    const spanCat = document.createElement("span");
    spanCat.className = "summary-cat";
    spanCat.textContent = cat.nome;

    const spanChoice = document.createElement("span");
    spanChoice.className = "summary-choice";
    if (indicado) {
      spanChoice.textContent = indicado.nome;
    } else {
      spanChoice.textContent = "Não respondida (pulada)";
      spanChoice.classList.add("is-blank");
    }

    li.appendChild(spanCat);
    li.appendChild(spanChoice);
    ulEl.appendChild(li);
  });
}

async function irParaResumo(foiPrimeiroVotoSemSecundarias = false) {
  if (salvamentosPendentes > 0) {
    btnSubmit.disabled = true;
    btnFinishEarly.disabled = true;
    const textoOriginal = btnSubmit.textContent;
    btnSubmit.textContent = "Salvando...";
    await filaSalvamento;
    btnSubmit.textContent = textoOriginal;
    btnSubmit.disabled = false;
    btnFinishEarly.disabled = false;
  }

  const obrigResp = contarRespondidas(categoriasObrigatorias);
  const obrigTotal = categoriasObrigatorias.length;
  const secResp = contarRespondidas(categoriasSecundarias);
  const secTotal = categoriasSecundarias.length;
  const faltamSec = secTotal - secResp;

  if (foiPrimeiroVotoSemSecundarias) {
    elSuccessTitle.textContent = "Voto registrado!";
    elSuccessSubtitle.textContent = "Seu voto foi gravado e o contador da capa recebeu +1.";
  } else if (secTotal > 0 && faltamSec > 0) {
    elSuccessTitle.textContent = "Resumo do seu voto";
    elSuccessSubtitle.textContent =
      `Suas categorias principais estão garantidas! Você respondeu ${secResp} de ${secTotal} categorias secundárias ` +
      `e pode voltar a qualquer momento antes do encerramento para completar ou alterar.`;
  } else {
    elSuccessTitle.textContent = "Voto completo!";
    elSuccessSubtitle.textContent =
      "Todas as suas escolhas estão salvas. Você pode voltar e alterar qualquer resposta antes do encerramento.";
  }

  elSummaryPrimaryCount.textContent = `${obrigResp}/${obrigTotal}`;
  preencherListaResumo(categoriasObrigatorias, elSummaryPrimaryList);

  if (secTotal > 0) {
    elSummarySecondarySection.hidden = false;
    elSummarySecondaryCount.textContent = `${secResp}/${secTotal}`;
    preencherListaResumo(categoriasSecundarias, elSummarySecondaryList);
    btnEditBallotSecondary.hidden = false;

    if (faltamSec > 0) {
      btnSummaryMissingSecondary.hidden = false;
      btnSummaryMissingSecondary.textContent = `Responder ${faltamSec} secundária(s) restante(s)`;
    } else {
      btnSummaryMissingSecondary.hidden = true;
    }
  } else {
    elSummarySecondarySection.hidden = true;
    btnEditBallotSecondary.hidden = true;
    btnSummaryMissingSecondary.hidden = true;
  }

  atualizarAvisoResumo();
  atualizarStatusCedula();
  mostrarPainel("success");
}

function abrirFasePrincipais(indice = 0) {
  faseAtual = "obrigatorias";
  indiceAtual = Math.max(0, Math.min(indice, categoriasObrigatorias.length - 1));
  renderizarCategoria();
  mostrarPainel("wizard");
}

function abrirFaseSecundarias(irParaPrimeiraEmBranco = true) {
  if (categoriasSecundarias.length === 0) {
    irParaResumo();
    return;
  }
  faseAtual = "secundarias";
  if (irParaPrimeiraEmBranco) {
    const primeiraVazia = categoriasSecundarias.findIndex((cat) => !respostas[cat.id]);
    indiceAtual = primeiraVazia !== -1 ? primeiraVazia : 0;
  } else {
    indiceAtual = 0;
  }
  renderizarCategoria();
  mostrarPainel("wizard");
}

async function carregarCategorias() {
  const resp = await fetch("./data/categorias.json", { cache: "no-store" });
  if (!resp.ok) {
    throw new Error(`Falha ao carregar data/categorias.json (HTTP ${resp.status}).`);
  }

  const dados = await resp.json();
  if (!Array.isArray(dados.categorias) || dados.categorias.length === 0) {
    throw new Error("O arquivo data/categorias.json não possui categorias válidas.");
  }

  return dados.categorias;
}

async function iniciarVotacao(user) {
  try {
    elUserInfo.textContent = user.email || user.displayName || "Conta conectada";

    const [listaCategorias, votoSnap] = await Promise.all([
      carregarCategorias(),
      getDoc(doc(db, "votos", user.uid))
    ]);

    todasCategorias = listaCategorias;
    categoriasObrigatorias = todasCategorias.filter((cat) => cat.tipo !== "secundaria");
    categoriasSecundarias = todasCategorias.filter((cat) => cat.tipo === "secundaria");

    if (categoriasObrigatorias.length === 0) {
      throw new Error("O arquivo data/categorias.json não possui categorias obrigatórias válidas.");
    }

    respostas = {};

    if (votoSnap.exists()) {
      jaVotou = true;
      const dadosVoto = votoSnap.data() || {};
      ultimaAtualizacao = dadosVoto.atualizadoEm || dadosVoto.criadoEm || null;
      const salvas = dadosVoto.respostas || {};

      // Pré-preenche apenas escolhas que ainda existem no JSON atual
      todasCategorias.forEach((cat) => {
        const salvo = salvas[cat.id];
        if (salvo && cat.indicados.some((i) => i.id === salvo)) {
          respostas[cat.id] = salvo;
        }
      });
    } else {
      jaVotou = false;
      ultimaAtualizacao = null;
    }

    atualizarStatusCedula();
    mostrarTela("app");

    // Se já respondeu todas as obrigatórias, abre direto no checkpoint de boas-vindas
    const primeiraObrigatoriaVazia = categoriasObrigatorias.findIndex((cat) => !respostas[cat.id]);
    if (jaVotou && primeiraObrigatoriaVazia === -1) {
      if (categoriasSecundarias.length > 0) {
        mostrarCheckpoint("retorno");
      } else {
        irParaResumo();
      }
    } else {
      abrirFasePrincipais(primeiraObrigatoriaVazia !== -1 ? primeiraObrigatoriaVazia : 0);
    }
  } catch (error) {
    console.error("Erro ao iniciar votação:", error);
    const detalhe = error.code ? ` (${error.code})` : "";
    mostrarErro(`Erro ao carregar os dados${detalhe}. ${error.message || ""}`.trim());
  }
}

async function salvarPrincipais() {
  const primeiroSemResposta = categoriasObrigatorias.findIndex((cat) => !respostas[cat.id]);
  if (primeiroSemResposta !== -1) {
    indiceAtual = primeiroSemResposta;
    renderizarCategoria();
    exibirFeedback("Selecione uma opção em todas as categorias principais antes de confirmar.");
    return;
  }

  btnSubmit.disabled = true;
  btnPrev.disabled = true;
  btnSubmit.textContent = "Salvando...";
  exibirFeedback("");

  // Aguarda qualquer salvamento automático anterior antes da transação
  if (salvamentosPendentes > 0) {
    await filaSalvamento;
  }

  const votoRef = doc(db, "votos", usuarioAtual.uid);
  const statsRef = doc(db, "meta", "estatisticas");
  const nomeUsuario = usuarioAtual.displayName || "";
  const emailUsuario = usuarioAtual.email || "";

  try {
    const foiPrimeiroVoto = await runTransaction(db, async (transaction) => {
      const votoSnap = await transaction.get(votoRef);

      if (!votoSnap.exists()) {
        const statsSnap = await transaction.get(statsRef);
        if (!statsSnap.exists()) {
          throw new Error("Documento meta/estatisticas não encontrado no Firestore.");
        }

        const totalAtual = statsSnap.data().totalVotantes;
        if (typeof totalAtual !== "number" || !Number.isInteger(totalAtual)) {
          throw new Error("Campo totalVotantes precisa ser um número inteiro (int64).");
        }

        const respostasPrincipais = {};
        categoriasObrigatorias.forEach((cat) => {
          respostasPrincipais[cat.id] = respostas[cat.id];
        });

        transaction.set(votoRef, {
          nome: nomeUsuario,
          email: emailUsuario,
          respostas: respostasPrincipais,
          criadoEm: serverTimestamp(),
          atualizadoEm: serverTimestamp()
        });
        transaction.update(statsRef, {
          totalVotantes: increment(1)
        });

        return true;
      }

      // Edição: preserva todas as respostas secundárias (ou antigas) já salvas no servidor
      const dadosAntigos = votoSnap.data() || {};
      const respostasMescladas = { ...(dadosAntigos.respostas || {}) };
      categoriasObrigatorias.forEach((cat) => {
        respostasMescladas[cat.id] = respostas[cat.id];
      });

      transaction.update(votoRef, {
        nome: nomeUsuario,
        email: emailUsuario,
        respostas: respostasMescladas,
        atualizadoEm: serverTimestamp()
      });

      return false;
    });

    jaVotou = true;
    ultimaAtualizacao = new Date();
    atualizarStatusCedula();

    if (categoriasSecundarias.length > 0) {
      mostrarCheckpoint(foiPrimeiroVoto ? "primeiro" : "atualizado");
    } else {
      irParaResumo(foiPrimeiroVoto);
    }
  } catch (error) {
    console.error("Erro ao salvar votos principais:", error.code, error.message, error);
    const codigo = error.code ? ` [${error.code}]` : "";
    exibirFeedback(`Não foi possível salvar seus votos principais${codigo}. ${error.message || ""}`.trim());
    btnSubmit.textContent = jaVotou ? "Salvar alterações principais" : "Confirmar votos principais";
  } finally {
    btnSubmit.disabled = false;
    btnPrev.disabled = false;
  }
}

async function fazerLogout(botao) {
  if (botao) botao.disabled = true;
  try {
    if (salvamentosPendentes > 0) {
      await filaSalvamento;
    }
    await signOut(auth);
  } catch (error) {
    console.error("Erro ao sair:", error);
    if (botao) botao.disabled = false;
    exibirFeedback("Não foi possível sair da conta agora. Tente novamente.");
  }
}

// Eventos do wizard
btnPrev.addEventListener("click", () => {
  if (indiceAtual > 0) {
    indiceAtual -= 1;
    renderizarCategoria();
  } else if (faseAtual === "secundarias") {
    mostrarCheckpoint("retorno");
  }
});

btnNext.addEventListener("click", () => {
  const lista = obterListaFase();
  const cat = lista[indiceAtual];

  if (faseAtual === "obrigatorias" && !respostas[cat.id]) {
    exibirFeedback("Selecione uma opção antes de avançar.");
    return;
  }

  if (indiceAtual < lista.length - 1) {
    indiceAtual += 1;
    renderizarCategoria();
  }
});

btnSubmit.addEventListener("click", () => {
  if (faseAtual === "obrigatorias") {
    salvarPrincipais();
  } else {
    irParaResumo();
  }
});

btnClearAnswer.addEventListener("click", () => {
  if (faseAtual !== "secundarias") return;
  const cat = categoriasSecundarias[indiceAtual];
  if (!cat || !respostas[cat.id]) return;

  delete respostas[cat.id];
  enfileirarSalvamentoSecundaria(cat.id, null);
  renderizarCategoria();
});

btnFinishEarly.addEventListener("click", () => irParaResumo());
btnRetryAutosave.addEventListener("click", reenviarErrosAutosave);

// Eventos do checkpoint
btnGoSecondary.addEventListener("click", () => abrirFaseSecundarias(true));
btnCheckpointSummary.addEventListener("click", () => irParaResumo());
btnEditPrimary.addEventListener("click", () => abrirFasePrincipais(0));

// Eventos do resumo
btnSummaryRetrySave.addEventListener("click", reenviarErrosAutosave);
btnSummaryMissingSecondary.addEventListener("click", () => abrirFaseSecundarias(true));
btnEditBallotPrimary.addEventListener("click", () => abrirFasePrincipais(0));
btnEditBallotSecondary.addEventListener("click", () => abrirFaseSecundarias(false));

// Eventos globais
btnRetry.addEventListener("click", () => window.location.reload());
btnErrorLogout.addEventListener("click", () => fazerLogout(btnErrorLogout));
btnLogout.addEventListener("click", () => fazerLogout(btnLogout));
btnSuccessLogout.addEventListener("click", () => fazerLogout(btnSuccessLogout));

onAuthStateChanged(
  auth,
  (user) => {
    authRespondido = true;
    clearTimeout(authTimeout);

    if (!user) {
      irParaCapa();
      return;
    }

    usuarioAtual = user;
    if (!inicializado) {
      inicializado = true;
      iniciarVotacao(user);
    }
  },
  (error) => {
    authRespondido = true;
    clearTimeout(authTimeout);
    console.error("Erro ao verificar sessão em votar.html:", error.code, error.message);
    mostrarErro(`Erro ao validar login (${error.code || "desconhecido"}).`);
  }
);

window.addEventListener("pageshow", (event) => {
  if (event.persisted && !auth.currentUser) {
    irParaCapa();
  }
});