import { auth, googleProvider, db } from "./firebase-config.js";
import {
  onAuthStateChanged,
  signInWithPopup,
  signOut
} from "https://www.gstatic.com/firebasejs/11.0.1/firebase-auth.js";
import {
  collection,
  doc,
  getDoc,
  getDocs
} from "https://www.gstatic.com/firebasejs/11.0.1/firebase-firestore.js";

// Estados da interface
const elLoading = document.getElementById("loading-state");
const elLogin = document.getElementById("login-state");
const elDenied = document.getElementById("denied-state");
const elError = document.getElementById("error-state");
const elDashboard = document.getElementById("dashboard-state");

// Elementos de login / erro / acesso negado
const btnGoogleLogin = document.getElementById("btn-google-login");
const btnGoogleLoginText = document.getElementById("btn-google-login-text");
const elLoginFeedback = document.getElementById("login-feedback");
const elDeniedEmail = document.getElementById("denied-email");
const btnDeniedSwitch = document.getElementById("btn-denied-switch");
const elErrorMsg = document.getElementById("error-message");
const btnRetry = document.getElementById("btn-retry");
const btnErrorLogout = document.getElementById("btn-error-logout");

// Elementos do dashboard
const elAdminUserInfo = document.getElementById("admin-user-info");
const btnRefresh = document.getElementById("btn-refresh");
const btnCopySummary = document.getElementById("btn-copy-summary");
const btnLogout = document.getElementById("btn-logout");
const elToast = document.getElementById("toast-msg");

const elIntegrityBanner = document.getElementById("integrity-banner");
const elIntegrityTitle = document.getElementById("integrity-title");
const elIntegrityDetail = document.getElementById("integrity-detail");

const elKpiVotosReais = document.getElementById("kpi-votos-reais");
const elKpiContadorCapa = document.getElementById("kpi-contador-capa");
const elKpiCategorias = document.getElementById("kpi-categorias");
const elKpiCategoriasSub = document.getElementById("kpi-categorias-sub");
const elKpiEditados = document.getElementById("kpi-editados");

const elAlertsSection = document.getElementById("alerts-section");
const elAlertsList = document.getElementById("alerts-list");

const elPrimaryCountBadge = document.getElementById("primary-count-badge");
const elPrimaryResultsContainer = document.getElementById("primary-results-container");
const elSecondaryPanel = document.getElementById("secondary-panel");
const elSecondaryCountBadge = document.getElementById("secondary-count-badge");
const elSecondaryResultsContainer = document.getElementById("secondary-results-container");

const elBallotsCount = document.getElementById("ballots-count");
const elBallotsContainer = document.getElementById("ballots-container");

let usuarioAtual = null;
let carregandoDados = false;
let ultimoUidCarregado = null;
let authRespondido = false;
let resumoTexto = "";
let toastTimer = null;

const authTimeout = setTimeout(() => {
  if (!authRespondido) {
    mostrarErro("A verificação da sessão demorou mais que o normal. Clique em tentar novamente.");
  }
}, 10000);

function mostrarTela(tela) {
  elLoading.hidden = tela !== "loading";
  elLogin.hidden = tela !== "login";
  elDenied.hidden = tela !== "denied";
  elError.hidden = tela !== "error";
  elDashboard.hidden = tela !== "dashboard";
}

function mostrarErro(mensagem) {
  elErrorMsg.textContent = mensagem;
  mostrarTela("error");
}

function mostrarToast(mensagem) {
  if (toastTimer) clearTimeout(toastTimer);
  elToast.textContent = mensagem;
  elToast.hidden = false;
  toastTimer = setTimeout(() => {
    elToast.hidden = true;
  }, 3500);
}

function formatarTimestamp(valor) {
  if (!valor) return "(sem data)";
  const data = typeof valor.toDate === "function" ? valor.toDate() : new Date(valor);
  if (Number.isNaN(data.getTime())) return "(data inválida)";
  return data.toLocaleString("pt-BR", {
    timeZone: "America/Sao_Paulo",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit"
  });
}

function obterTimestampMs(valor) {
  if (!valor) return null;
  if (typeof valor.toMillis === "function") return valor.toMillis();
  const data = new Date(valor);
  return Number.isNaN(data.getTime()) ? null : data.getTime();
}

async function carregarCategorias() {
  const resp = await fetch("./data/categorias.json", { cache: "no-store" });
  if (!resp.ok) {
    throw new Error(`Falha ao carregar data/categorias.json (HTTP ${resp.status}).`);
  }

  const dados = await resp.json();
  if (!Array.isArray(dados.categorias)) {
    throw new Error("Formato inválido: data/categorias.json precisa ter o array 'categorias'.");
  }

  return dados.categorias;
}

function renderizarIntegridade({ totalReal, statsExiste, totalContador, contadorEhInteiro }) {
  elKpiVotosReais.textContent = String(totalReal);
  elKpiContadorCapa.textContent = statsExiste ? String(totalContador) : "—";

  elIntegrityBanner.classList.remove("is-ok", "is-warn");

  if (!statsExiste) {
    elIntegrityBanner.classList.add("is-warn");
    elIntegrityTitle.textContent = "Atenção: documento meta/estatisticas não encontrado";
    elIntegrityDetail.textContent = `Foram encontradas ${totalReal} cédulas em votos/, mas o contador da capa não existe.`;
    return;
  }

  if (contadorEhInteiro && totalContador === totalReal) {
    elIntegrityBanner.classList.add("is-ok");
    elIntegrityTitle.textContent = "Contagem conferida: valores batem";
    elIntegrityDetail.textContent = `Existem ${totalReal} cédulas em votos/ e meta/estatisticas.totalVotantes está em ${totalContador}.`;
    return;
  }

  elIntegrityBanner.classList.add("is-warn");
  elIntegrityTitle.textContent = "Contagem divergente — verifique o Firestore";
  elIntegrityDetail.textContent =
    `Existem ${totalReal} cédulas em votos/, mas meta/estatisticas.totalVotantes está em ${totalContador} (tipo: ${typeof totalContador}).`;
}

function renderizarAlertas(categoriasOrfas, placar) {
  const mensagens = [];

  for (const orfa of categoriasOrfas) {
    mensagens.push(
      `Categoria ausente no JSON: "${orfa.catId}" -> "${orfa.valor}" (conta: ${orfa.identificador}, uid: ${orfa.uid})`
    );
  }

  for (const cat of placar) {
    for (const inv of cat.invalidos) {
      mensagens.push(
        `Indicado ausente no JSON em "${cat.nome}" [${cat.id}]: "${inv.valor}" (conta: ${inv.identificador}, uid: ${inv.uid})`
      );
    }
  }

  elAlertsList.replaceChildren();
  if (mensagens.length === 0) {
    elAlertsSection.hidden = true;
    return;
  }

  for (const texto of mensagens) {
    const li = document.createElement("li");
    li.textContent = texto;
    elAlertsList.appendChild(li);
  }
  elAlertsSection.hidden = false;
}

function renderizarGrupoPlacar(listaPlacar, containerEl, linhasResumo) {
  containerEl.replaceChildren();

  if (listaPlacar.length === 0) {
    const p = document.createElement("p");
    p.className = "res-empty-text";
    p.textContent = "Nenhuma categoria neste grupo.";
    containerEl.appendChild(p);
    return;
  }

  for (const cat of listaPlacar) {
    const ordenados = Array.from(cat.opcoes.values()).sort((a, b) => {
      if (b.votos !== a.votos) return b.votos - a.votos;
      return a.nome.localeCompare(b.nome, "pt-BR");
    });

    const totalValidos = ordenados.reduce((soma, item) => soma + item.votos, 0);
    const maiorVoto = ordenados.length > 0 ? ordenados[0].votos : 0;
    const lideres = maiorVoto > 0 ? ordenados.filter((item) => item.votos === maiorVoto) : [];

    // Card recolhível (dropdown individual por categoria)
    const card = document.createElement("details");
    card.className = "res-cat-card";

    // Cabeçalho clicável (mostra apenas título + total de votos, sem spoiler)
    const summaryEl = document.createElement("summary");
    summaryEl.className = "res-cat-summary";

    const title = document.createElement("span");
    title.className = "res-cat-title";
    title.textContent = cat.nome;

    const summaryRight = document.createElement("span");
    summaryRight.className = "res-cat-summary-right";

    const votesPill = document.createElement("span");
    votesPill.className = "res-cat-votes-pill";
    votesPill.textContent = totalValidos === 0
      ? "Sem votos"
      : `${totalValidos} ${totalValidos === 1 ? "voto" : "votos"}`;

    const chevron = document.createElement("span");
    chevron.className = "res-chevron";
    chevron.setAttribute("aria-hidden", "true");

    summaryRight.appendChild(votesPill);
    summaryRight.appendChild(chevron);
    summaryEl.appendChild(title);
    summaryEl.appendChild(summaryRight);
    card.appendChild(summaryEl);

    // Conteúdo expandido da categoria
    const body = document.createElement("div");
    body.className = "res-cat-body";

    const metaRow = document.createElement("div");
    metaRow.className = "res-cat-meta";

    const badge = document.createElement("span");
    badge.className = "res-outcome-badge";

    let linhaResultado = "";
    if (maiorVoto === 0) {
      badge.classList.add("is-empty");
      badge.textContent = "Sem votos ainda";
      linhaResultado = "Sem votos ainda";
    } else if (lideres.length === 1) {
      badge.classList.add("is-winner");
      badge.textContent = `Ganhador: ${lideres[0].nome} (${maiorVoto} ${maiorVoto === 1 ? "voto" : "votos"})`;
      linhaResultado = `Ganhador: ${lideres[0].nome}`;
    } else {
      const nomesEmpate = lideres.map((l) => l.nome).join(" / ");
      badge.classList.add("is-tie");
      badge.textContent = `Empate (${lideres.length}): ${nomesEmpate} (${maiorVoto} ${maiorVoto === 1 ? "voto" : "votos"})`;
      linhaResultado = `Empate: ${nomesEmpate}`;
    }

    const catIdEl = document.createElement("span");
    catIdEl.className = "res-cat-id";
    catIdEl.textContent = `id: ${cat.id}`;

    metaRow.appendChild(badge);
    metaRow.appendChild(catIdEl);
    body.appendChild(metaRow);

    linhasResumo.push(`${cat.nome} — ${linhaResultado} (${totalValidos} ${totalValidos === 1 ? "voto válido" : "votos válidos"})`);

    // Lista de indicados
    const listEl = document.createElement("div");
    listEl.className = "res-nominee-list";

    ordenados.forEach((item, index) => {
      const ehLider = maiorVoto > 0 && item.votos === maiorVoto;
      const pctNum = totalValidos > 0 ? (item.votos / totalValidos) * 100 : 0;
      const pctTexto = pctNum.toFixed(1).replace(".", ",");

      const row = document.createElement("div");
      row.className = "res-nominee-row";
      if (ehLider) row.classList.add("is-leader");

      const top = document.createElement("div");
      top.className = "res-nominee-top";

      const left = document.createElement("div");
      left.className = "res-nominee-left";

      const rank = document.createElement("span");
      rank.className = "res-rank";
      rank.textContent = `${index + 1}º`;

      const name = document.createElement("span");
      name.className = "res-nominee-name";
      name.textContent = item.nome;

      const idEl = document.createElement("span");
      idEl.className = "res-nominee-id";
      idEl.textContent = `[${item.id}]`;

      left.appendChild(rank);
      left.appendChild(name);
      left.appendChild(idEl);

      const stats = document.createElement("span");
      stats.className = "res-nominee-stats";
      stats.textContent = `${item.votos} ${item.votos === 1 ? "voto" : "votos"} (${pctTexto}%)`;

      top.appendChild(left);
      top.appendChild(stats);

      const track = document.createElement("div");
      track.className = "res-bar-track";
      const fill = document.createElement("div");
      fill.className = "res-bar-fill";
      fill.style.width = `${pctNum.toFixed(1)}%`;
      track.appendChild(fill);

      row.appendChild(top);
      row.appendChild(track);

      if (item.eleitores.length > 0) {
        const details = document.createElement("details");
        details.className = "res-voters-details";

        const summary = document.createElement("summary");
        summary.className = "res-voters-summary";
        summary.textContent = `Ver quem votou (${item.eleitores.length})`;

        const ul = document.createElement("ul");
        ul.className = "res-voters-list";
        for (const eleitor of item.eleitores) {
          const li = document.createElement("li");
          li.textContent = eleitor;
          ul.appendChild(li);
        }

        details.appendChild(summary);
        details.appendChild(ul);
        row.appendChild(details);
      }

      listEl.appendChild(row);
      linhasResumo.push(`  ${index + 1}º ${item.nome}: ${item.votos} (${pctTexto}%)`);
    });

    body.appendChild(listEl);

    // Rodapé da categoria
    const footer = document.createElement("footer");
    footer.className = "res-cat-footer";
    footer.textContent =
      `Votos válidos: ${totalValidos} • Em branco: ${cat.emBranco} • Inválidos/órfãos: ${cat.invalidos.length}`;
    body.appendChild(footer);

    card.appendChild(body);
    containerEl.appendChild(card);
    linhasResumo.push("");
  }
}

function renderizarPlacar(placarPrincipais, placarSecundarias, totalReal) {
  const linhasResumo = [`CUWARDS 2026 — RESULTADO PARCIAL/FINAL`, `Total de votantes: ${totalReal}`, ""];

  elPrimaryCountBadge.textContent =
    `${placarPrincipais.length} ${placarPrincipais.length === 1 ? "categoria" : "categorias"}`;
  linhasResumo.push("=== CATEGORIAS PRINCIPAIS (OBRIGATÓRIAS) ===", "");
  renderizarGrupoPlacar(placarPrincipais, elPrimaryResultsContainer, linhasResumo);

  if (placarSecundarias.length > 0) {
    elSecondaryPanel.hidden = false;
    elSecondaryCountBadge.textContent =
      `${placarSecundarias.length} ${placarSecundarias.length === 1 ? "categoria" : "categorias"}`;
    linhasResumo.push("=== CATEGORIAS SECUNDÁRIAS (OPCIONAIS) ===", "");
    renderizarGrupoPlacar(placarSecundarias, elSecondaryResultsContainer, linhasResumo);
  } else {
    elSecondaryPanel.hidden = true;
    elSecondaryResultsContainer.replaceChildren();
  }

  resumoTexto = linhasResumo.join("\n").trim();
}

function criarBlocoRespostasCedula(titulo, listaCats, respostas, mapaCategorias) {
  const wrapper = document.createElement("div");
  wrapper.className = "res-ballot-subgroup";

  const subTitle = document.createElement("h4");
  subTitle.className = "res-ballot-subgroup-title";
  const respondidas = listaCats.filter((c) => Boolean(respostas[c.id])).length;
  subTitle.textContent = `${titulo} (${respondidas}/${listaCats.length})`;
  wrapper.appendChild(subTitle);

  for (const cat of listaCats) {
    const valor = respostas[cat.id];
    const row = document.createElement("p");
    row.className = "res-ballot-answer-row";

    const label = document.createTextNode(`${cat.nome}: `);
    const strong = document.createElement("strong");

    if (!valor) {
      strong.textContent = "(em branco)";
      strong.className = "is-muted";
    } else {
      const ind = mapaCategorias.get(cat.id)?.indicados.find((i) => i.id === valor);
      strong.textContent = ind ? ind.nome : `${valor} (id fora do JSON)`;
    }

    row.appendChild(label);
    row.appendChild(strong);
    wrapper.appendChild(row);
  }

  return wrapper;
}

function renderizarCedulas(cedulas, categoriasPrincipais, categoriasSecundarias) {
  elBallotsCount.textContent = String(cedulas.length);
  elBallotsContainer.replaceChildren();

  if (cedulas.length === 0) {
    const p = document.createElement("p");
    p.className = "res-empty-text";
    p.textContent = "Nenhuma cédula registrada em votos/ ainda.";
    elBallotsContainer.appendChild(p);
    return;
  }

  const todas = [...categoriasPrincipais, ...categoriasSecundarias];
  const mapaCategorias = new Map(todas.map((c) => [c.id, c]));
  const idsValidos = new Set(todas.map((c) => c.id));

  for (const cedula of cedulas) {
    const item = document.createElement("article");
    item.className = "res-ballot-item";

    const head = document.createElement("div");
    head.className = "res-ballot-head";

    const identity = document.createElement("div");
    identity.className = "res-ballot-identity";

    const name = document.createElement("span");
    name.className = "res-ballot-name";
    name.textContent = cedula.nome;

    const email = document.createElement("span");
    email.className = "res-ballot-email";
    email.textContent = cedula.email;

    const uid = document.createElement("span");
    uid.className = "res-ballot-uid";
    uid.textContent = `UID: ${cedula.uid}`;

    identity.appendChild(name);
    identity.appendChild(email);
    identity.appendChild(uid);
    head.appendChild(identity);

    if (cedula.editado) {
      const tag = document.createElement("span");
      tag.className = "res-tag-edited";
      tag.textContent = "Editado";
      head.appendChild(tag);
    }

    const dates = document.createElement("p");
    dates.className = "res-ballot-dates";
    dates.textContent = `Criado em: ${cedula.criadoEm} • Atualizado em: ${cedula.atualizadoEm}`;

    const answers = document.createElement("div");
    answers.className = "res-ballot-answers";

    if (categoriasPrincipais.length > 0) {
      answers.appendChild(
        criarBlocoRespostasCedula("Principais", categoriasPrincipais, cedula.respostas, mapaCategorias)
      );
    }

    if (categoriasSecundarias.length > 0) {
      answers.appendChild(
        criarBlocoRespostasCedula("Secundárias", categoriasSecundarias, cedula.respostas, mapaCategorias)
      );
    }

    const chavesOrfas = Object.keys(cedula.respostas).filter((catId) => !idsValidos.has(catId));
    if (chavesOrfas.length > 0) {
      const orfasWrap = document.createElement("div");
      orfasWrap.className = "res-ballot-subgroup";

      const orfasTitle = document.createElement("h4");
      orfasTitle.className = "res-ballot-subgroup-title";
      orfasTitle.textContent = `Fora do JSON (${chavesOrfas.length})`;
      orfasWrap.appendChild(orfasTitle);

      for (const catId of chavesOrfas) {
        const row = document.createElement("p");
        row.className = "res-ballot-answer-row";
        row.appendChild(document.createTextNode(`${catId}: `));
        const strong = document.createElement("strong");
        strong.textContent = `${cedula.respostas[catId]} (categoria ausente no JSON)`;
        row.appendChild(strong);
        orfasWrap.appendChild(row);
      }

      answers.appendChild(orfasWrap);
    }

    item.appendChild(head);
    item.appendChild(dates);
    item.appendChild(answers);
    elBallotsContainer.appendChild(item);
  }
}

async function carregarApuracao(user) {
  if (carregandoDados) return;
  carregandoDados = true;
  elLoginFeedback.hidden = true;
  mostrarTela("loading");
  btnRefresh.disabled = true;

  try {
    // 1. Primeiro testa acesso à coleção votos (se não for admin, Firestore retorna permission-denied)
    const votosSnap = await getDocs(collection(db, "votos"));

    // 2. Autorizado: carrega o JSON de categorias e o contador público da capa
    const [categorias, statsSnap] = await Promise.all([
      carregarCategorias(),
      getDoc(doc(db, "meta", "estatisticas"))
    ]);

    const categoriasPrincipais = categorias.filter((c) => c.tipo !== "secundaria");
    const categoriasSecundarias = categorias.filter((c) => c.tipo === "secundaria");

    const totalReal = votosSnap.size;
    const statsExiste = statsSnap.exists();
    const totalContador = statsExiste ? statsSnap.data().totalVotantes : null;
    const contadorEhInteiro = typeof totalContador === "number" && Number.isInteger(totalContador);

    const placar = categorias.map((cat) => ({
      id: cat.id,
      nome: cat.nome,
      tipo: cat.tipo === "secundaria" ? "secundaria" : "obrigatoria",
      opcoes: new Map(
        (Array.isArray(cat.indicados) ? cat.indicados : []).map((ind) => [
          ind.id,
          { id: ind.id, nome: ind.nome, votos: 0, eleitores: [] }
        ])
      ),
      emBranco: 0,
      invalidos: []
    }));

    const idsCategoriasValidas = new Set(categorias.map((c) => c.id));
    const categoriasOrfas = [];
    const cedulas = [];
    let totalEditados = 0;

    votosSnap.forEach((docSnap) => {
      const uid = docSnap.id;
      const data = docSnap.data() || {};
      const nome = data.nome || "(sem nome)";
      const email = data.email || "(sem e-mail)";
      const identificador = data.email ? (data.nome ? `${data.nome} <${data.email}>` : data.email) : nome;
      const respostas = data.respostas && typeof data.respostas === "object" ? data.respostas : {};

      const criadoMs = obterTimestampMs(data.criadoEm);
      const atualizadoMs = obterTimestampMs(data.atualizadoEm);
      const editado = criadoMs !== null && atualizadoMs !== null && atualizadoMs > criadoMs;
      if (editado) totalEditados += 1;

      cedulas.push({
        uid,
        nome,
        email,
        criadoEm: formatarTimestamp(data.criadoEm),
        atualizadoEm: formatarTimestamp(data.atualizadoEm),
        ordenacaoMs: atualizadoMs ?? criadoMs ?? 0,
        editado,
        respostas
      });

      for (const catId of Object.keys(respostas)) {
        if (!idsCategoriasValidas.has(catId)) {
          categoriasOrfas.push({ uid, identificador, catId, valor: respostas[catId] });
        }
      }

      for (const cat of placar) {
        const escolha = respostas[cat.id];
        if (!escolha) {
          cat.emBranco += 1;
          continue;
        }
        const opcao = cat.opcoes.get(escolha);
        if (!opcao) {
          cat.invalidos.push({ uid, identificador, valor: escolha });
          continue;
        }
        opcao.votos += 1;
        opcao.eleitores.push(identificador);
      }
    });

    cedulas.sort((a, b) => b.ordenacaoMs - a.ordenacaoMs);

    const placarPrincipais = placar.filter((c) => c.tipo === "obrigatoria");
    const placarSecundarias = placar.filter((c) => c.tipo === "secundaria");

    elAdminUserInfo.textContent = user.email || user.displayName || "Admin";
    elKpiCategorias.textContent = String(categorias.length);
    elKpiCategoriasSub.textContent =
      `${categoriasPrincipais.length} princ. • ${categoriasSecundarias.length} sec.`;
    elKpiEditados.textContent = String(totalEditados);

    renderizarIntegridade({ totalReal, statsExiste, totalContador, contadorEhInteiro });
    renderizarAlertas(categoriasOrfas, placar);
    renderizarPlacar(placarPrincipais, placarSecundarias, totalReal);
    renderizarCedulas(cedulas, categoriasPrincipais, categoriasSecundarias);

    ultimoUidCarregado = user.uid;
    mostrarTela("dashboard");
  } catch (error) {
    console.error("Erro ao carregar apuração:", error.code, error.message, error);

    if (error.code === "permission-denied") {
      ultimoUidCarregado = user.uid;
      elDeniedEmail.textContent = user.email || user.displayName || user.uid;
      mostrarTela("denied");
    } else {
      const codigo = error.code ? ` [${error.code}]` : "";
      mostrarErro(`Falha ao consultar dados${codigo}. ${error.message || ""}`.trim());
    }
  } finally {
    carregandoDados = false;
    btnRefresh.disabled = false;
  }
}

async function copiarPlacar() {
  if (!resumoTexto) {
    mostrarToast("Nenhum placar carregado para copiar.");
    return;
  }

  try {
    await navigator.clipboard.writeText(resumoTexto);
    mostrarToast("Placar copiado para a área de transferência.");
  } catch (error) {
    try {
      const textarea = document.createElement("textarea");
      textarea.value = resumoTexto;
      textarea.setAttribute("readonly", "");
      textarea.style.position = "fixed";
      textarea.style.opacity = "0";
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand("copy");
      document.body.removeChild(textarea);
      mostrarToast("Placar copiado para a área de transferência.");
    } catch (fallbackError) {
      console.error("Falha ao copiar placar:", error, fallbackError);
      mostrarToast("Não foi possível copiar automaticamente. Veja o erro no Console (F12).");
    }
  }
}

async function fazerLogout(botao) {
  if (botao) botao.disabled = true;
  try {
    await signOut(auth);
  } catch (error) {
    console.error("Erro ao sair da conta:", error);
    mostrarToast(`Não foi possível sair da conta (${error.code || "erro"}).`);
  } finally {
    if (botao) botao.disabled = false;
  }
}

// Eventos
btnGoogleLogin.addEventListener("click", async () => {
  btnGoogleLogin.disabled = true;
  btnGoogleLoginText.textContent = "Conectando...";
  elLoginFeedback.hidden = true;

  try {
    googleProvider.setCustomParameters({ prompt: "select_account" });
    await signInWithPopup(auth, googleProvider);
  } catch (error) {
    console.error("Erro no login admin:", error.code, error.message);
    if (error.code !== "auth/popup-closed-by-user") {
      elLoginFeedback.textContent = `Não foi possível entrar [${error.code || "erro"}]: ${error.message || ""}`.trim();
      elLoginFeedback.hidden = false;
    }
  } finally {
    btnGoogleLogin.disabled = false;
    btnGoogleLoginText.textContent = "Entrar com Google";
  }
});

btnDeniedSwitch.addEventListener("click", () => fazerLogout(btnDeniedSwitch));
btnErrorLogout.addEventListener("click", () => fazerLogout(btnErrorLogout));
btnLogout.addEventListener("click", () => fazerLogout(btnLogout));

btnRetry.addEventListener("click", () => {
  if (usuarioAtual) {
    carregarApuracao(usuarioAtual);
  } else {
    window.location.reload();
  }
});

btnRefresh.addEventListener("click", () => {
  if (usuarioAtual) carregarApuracao(usuarioAtual);
});

btnCopySummary.addEventListener("click", copiarPlacar);

onAuthStateChanged(
  auth,
  (user) => {
    authRespondido = true;
    clearTimeout(authTimeout);

    if (!user) {
      usuarioAtual = null;
      ultimoUidCarregado = null;
      mostrarTela("login");
      return;
    }

    usuarioAtual = user;
    if (ultimoUidCarregado !== user.uid) {
      carregarApuracao(user);
    }
  },
  (error) => {
    authRespondido = true;
    clearTimeout(authTimeout);
    console.error("Erro ao verificar sessão em resultados.html:", error.code, error.message);
    mostrarErro(`Erro ao validar sessão (${error.code || "desconhecido"}).`);
  }
);