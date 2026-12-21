import { auth, googleProvider, db } from "./firebase-config.js";
import { signInWithPopup, onAuthStateChanged } from "https://www.gstatic.com/firebasejs/11.0.1/firebase-auth.js";
import { doc, onSnapshot } from "https://www.gstatic.com/firebasejs/11.0.1/firebase-firestore.js";

// ==================================================
// CONFIGURAÇÃO DA DATA LIMITE (horário de Brasília)
// ==================================================
const DATA_LIMITE = new Date("2027-01-01T00:00:00-03:00");

// Elementos do DOM
const elDias = document.getElementById("dias");
const elHoras = document.getElementById("horas");
const elMinutos = document.getElementById("minutos");
const elCountdownGrid = document.getElementById("countdown-grid");

const btnLogin = document.getElementById("btn-login");
const btnLoginText = document.getElementById("btn-login-text");
const elSocialProofText = document.getElementById("social-proof-text");

let redirecionando = false;
let socialProofIniciado = false;

function irParaVotacao() {
  if (redirecionando) return;
  redirecionando = true;
  window.location.replace("./votar.html");
}

function revelarCapa() {
  document.body.classList.remove("auth-checking");
}

// ==================================================
// 1. COUNTDOWN TIMER
// ==================================================
function atualizarCountdown() {
  const agora = new Date();
  const diferenca = DATA_LIMITE - agora;

  if (diferenca <= 0) {
    elCountdownGrid.innerHTML = `<p class="countdown-encerrado">Votação encerrada!</p>`;
    clearInterval(timerInterval);
    return;
  }

  const totalMinutos = Math.floor(diferenca / (1000 * 60));
  const dias = Math.floor(totalMinutos / (60 * 24));
  const horas = Math.floor((totalMinutos % (60 * 24)) / 60);
  const minutos = totalMinutos % 60;

  elDias.textContent = String(dias).padStart(2, "0");
  elHoras.textContent = String(horas).padStart(2, "0");
  elMinutos.textContent = String(minutos).padStart(2, "0");
}

atualizarCountdown();
const timerInterval = setInterval(atualizarCountdown, 1000);

// ==================================================
// 2. SOCIAL PROOF DINÂMICO (Firestore: meta/estatisticas)
// ==================================================
function iniciarSocialProof() {
  if (socialProofIniciado) return;
  socialProofIniciado = true;

  const statsRef = doc(db, "meta", "estatisticas");

  onSnapshot(
    statsRef,
    (snapshot) => {
      if (snapshot.exists()) {
        const total = snapshot.data().totalVotantes ?? 0;
        if (total === 0) {
          elSocialProofText.textContent = "Seja o primeiro a votar!";
        } else if (total === 1) {
          elSocialProofText.textContent = "1 amigo já votou • Falta você!";
        } else {
          elSocialProofText.textContent = `${total} amigos já votaram • Falta você!`;
        }
      } else {
        elSocialProofText.textContent = "Votação aberta • Seja o primeiro!";
      }
    },
    (error) => {
      console.warn("Não foi possível ler meta/estatisticas:", error.code);
      elSocialProofText.textContent = "Votação aberta • Falta você!";
    }
  );
}

// ==================================================
// 3. CONTROLE DE SESSÃO E REDIRECIONAMENTO
// ==================================================
onAuthStateChanged(
  auth,
  (user) => {
    if (user) {
      irParaVotacao();
      return;
    }

    revelarCapa();
    iniciarSocialProof();
  },
  (error) => {
    console.error("Erro ao verificar sessão em index.html:", error.code, error.message);
    revelarCapa();
    iniciarSocialProof();
  }
);

window.addEventListener("pageshow", (event) => {
  if (event.persisted && auth.currentUser) {
    irParaVotacao();
  }
});

// ==================================================
// 4. LOGIN COM GOOGLE
// ==================================================
btnLogin.addEventListener("click", async () => {
  btnLogin.disabled = true;
  btnLoginText.textContent = "Conectando...";

  try {
    googleProvider.setCustomParameters({ prompt: "select_account" });
    await signInWithPopup(auth, googleProvider);
    irParaVotacao();
  } catch (error) {
    console.error("Erro no login com Google:", error.code, error.message);
    btnLoginText.textContent = "Entrar com Google para votar";
    btnLogin.disabled = false;

    if (error.code === "auth/popup-blocked") {
      alert("O navegador bloqueou o pop-up de login. Permita pop-ups para este site ou abra o link no Chrome/Safari.");
    } else if (error.code !== "auth/popup-closed-by-user") {
      alert("Não foi possível fazer login. Se estiver abrindo pelo WhatsApp, tente abrir no Chrome ou Safari.");
    }
  }
});