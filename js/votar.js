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

const elWizard = document.getElementById("wizard-panel");
const elProgressText = document.getElementById("progress-text");
const elProgressPercent = document.getElementById("progress-percent");
const elProgressFill = document.getElementById("progress-fill");
const elCategoryTitle = document.getElementById("category-title");
const elCategoryDesc = document.getElementById("category-desc");
const elNomineesGrid = document.getElementById("nominees-grid");
const elFeedback = document.getElementById("feedback-msg");

const btnPrev = document.getElementById("btn-prev");
const btnNext = document.getElementById("btn-next");
const btnSubmit = document.getElementById("btn-submit");

const elSuccess = document.getElementById("success-state");
const elSuccessTitle = document.getElementById("success-title");
const elSuccessSubtitle = document.getElementById("success-subtitle");
const elSummaryList = document.getElementById("summary-list");
const btnEditBallot = document.getElementById("btn-edit-ballot");

const btnRetry = document.getElementById("btn-retry");
const btnErrorLogout = document.getElementById("btn-error-logout");
const btnLogout = document.getElementById("btn-logout");
const btnSuccessLogout = document.getElementById("btn-success-logout");

// Estado local
let usuarioAtual = null;
let categorias = [];
let respostas = {};
let indiceAtual = 0;
let jaVotou = false;
let ultimaAtualizacao = null;
let redirecionando = false;
let inicializado = false;
let authRespondido = false;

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

function atualizarStatusCedula() {
  if (jaVotou) {
    elBallotStatus.classList.add("is-edit");
    const quando = formatarData(ultimaAtualizacao);
    elBallotStatus.textContent = quando
      ? `Você já votou (última atualização em ${quando}). Se quiser, pode alterar sua escolha abaixo.`
      : "Você já votou. Se quiser, pode alterar sua escolha abaixo.";
  } else {
    elBallotStatus.classList.remove("is-edit");
    elBallotStatus.textContent = "Escolha sua opção abaixo e confirme para registrar seu voto.";
  }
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
  const total = categorias.length;
  const respondidas = categorias.filter((cat) => Boolean(respostas[cat.id])).length;
  const pct = total > 0 ? Math.round((respondidas / total) * 100) : 0;

  elProgressText.textContent = `Categoria ${indiceAtual + 1} de ${total}`;
  elProgressPercent.textContent = `${pct}% respondido`;
  elProgressFill.style.width = `${pct}%`;
}

function renderizarCategoria() {
  const categoria = categorias[indiceAtual];
  if (!categoria) return;

  exibirFeedback("");
  atualizarProgresso();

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
      renderizarCategoria();
    });

    elNomineesGrid.appendChild(btn);
  });

  const ehPrimeira = indiceAtual === 0;
  const ehUltima = indiceAtual === categorias.length - 1;

  btnPrev.hidden = ehPrimeira;
  btnNext.hidden = ehUltima;
  btnSubmit.hidden = !ehUltima;
  btnSubmit.textContent = jaVotou ? "Salvar alteração" : "Confirmar voto";
}

function mostrarConfirmacao(foiPrimeiroVoto, respostasSalvas) {
  elSuccessTitle.textContent = foiPrimeiroVoto ? "Voto registrado!" : "Voto atualizado!";
  elSuccessSubtitle.textContent = foiPrimeiroVoto
    ? "Seu voto foi gravado e o contador da capa recebeu +1."
    : "Sua alteração foi salva. Como você já tinha votado, o contador da capa não foi duplicado.";

  elSummaryList.replaceChildren();
  categorias.forEach((cat) => {
    const idEscolhido = respostasSalvas[cat.id];
    const indicado = cat.indicados.find((i) => i.id === idEscolhido);

    const li = document.createElement("li");
    li.className = "summary-item";

    const spanCat = document.createElement("span");
    spanCat.className = "summary-cat";
    spanCat.textContent = cat.nome;

    const spanChoice = document.createElement("span");
    spanChoice.className = "summary-choice";
    spanChoice.textContent = indicado ? indicado.nome : "(não respondida)";

    li.appendChild(spanCat);
    li.appendChild(spanChoice);
    elSummaryList.appendChild(li);
  });

  elWizard.hidden = true;
  elSuccess.hidden = false;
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

    categorias = listaCategorias;
    respostas = {};

    if (votoSnap.exists()) {
      jaVotou = true;
      const dadosVoto = votoSnap.data() || {};
      ultimaAtualizacao = dadosVoto.atualizadoEm || dadosVoto.criadoEm || null;
      const salvas = dadosVoto.respostas || {};

      // Pré-preenche apenas escolhas que ainda existem no JSON atual
      categorias.forEach((cat) => {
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
    indiceAtual = 0;
    renderizarCategoria();
    elWizard.hidden = false;
    elSuccess.hidden = true;
    mostrarTela("app");
  } catch (error) {
    console.error("Erro ao iniciar votação:", error);
    const detalhe = error.code ? ` (${error.code})` : "";
    mostrarErro(`Erro ao carregar os dados${detalhe}. ${error.message || ""}`.trim());
  }
}

async function salvarVoto() {
  const primeiroSemResposta = categorias.findIndex((cat) => !respostas[cat.id]);
  if (primeiroSemResposta !== -1) {
    indiceAtual = primeiroSemResposta;
    renderizarCategoria();
    exibirFeedback("Selecione uma opção antes de confirmar seu voto.");
    return;
  }

  btnSubmit.disabled = true;
  btnPrev.disabled = true;
  btnSubmit.textContent = "Salvando...";
  exibirFeedback("");

  const votoRef = doc(db, "votos", usuarioAtual.uid);
  const statsRef = doc(db, "meta", "estatisticas");
  const nomeUsuario = usuarioAtual.displayName || "";
  const emailUsuario = usuarioAtual.email || "";

  try {
    const resultado = await runTransaction(db, async (transaction) => {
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

        const respostasNovas = { ...respostas };
        transaction.set(votoRef, {
          nome: nomeUsuario,
          email: emailUsuario,
          respostas: respostasNovas,
          criadoEm: serverTimestamp(),
          atualizadoEm: serverTimestamp()
        });
        transaction.update(statsRef, {
          totalVotantes: increment(1)
        });

        return { foiPrimeiroVoto: true, respostasSalvas: respostasNovas };
      }

      const dadosAntigos = votoSnap.data() || {};
      const respostasMescladas = { ...(dadosAntigos.respostas || {}), ...respostas };

      transaction.update(votoRef, {
        nome: nomeUsuario,
        email: emailUsuario,
        respostas: respostasMescladas,
        atualizadoEm: serverTimestamp()
      });

      return { foiPrimeiroVoto: false, respostasSalvas: respostasMescladas };
    });

    jaVotou = true;
    ultimaAtualizacao = new Date();
    atualizarStatusCedula();
    mostrarConfirmacao(resultado.foiPrimeiroVoto, resultado.respostasSalvas);
  } catch (error) {
    console.error("Erro ao salvar voto:", error.code, error.message, error);
    const codigo = error.code ? ` [${error.code}]` : "";
    exibirFeedback(`Não foi possível salvar seu voto${codigo}. ${error.message || ""}`.trim());
    btnSubmit.textContent = jaVotou ? "Salvar alteração" : "Confirmar voto";
  } finally {
    btnSubmit.disabled = false;
    btnPrev.disabled = false;
  }
}

async function fazerLogout(botao) {
  if (botao) botao.disabled = true;
  try {
    await signOut(auth);
  } catch (error) {
    console.error("Erro ao sair:", error);
    if (botao) botao.disabled = false;
    exibirFeedback("Não foi possível sair da conta agora. Tente novamente.");
  }
}

// Eventos
btnPrev.addEventListener("click", () => {
  if (indiceAtual > 0) {
    indiceAtual -= 1;
    renderizarCategoria();
  }
});

btnNext.addEventListener("click", () => {
  const cat = categorias[indiceAtual];
  if (!respostas[cat.id]) {
    exibirFeedback("Selecione uma opção antes de avançar.");
    return;
  }
  if (indiceAtual < categorias.length - 1) {
    indiceAtual += 1;
    renderizarCategoria();
  }
});

btnSubmit.addEventListener("click", salvarVoto);

btnEditBallot.addEventListener("click", () => {
  elSuccess.hidden = true;
  elWizard.hidden = false;
  renderizarCategoria();
});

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