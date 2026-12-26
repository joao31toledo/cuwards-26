import { auth, db } from "./firebase-config.js";
import { onAuthStateChanged } from "https://www.gstatic.com/firebasejs/11.0.1/firebase-auth.js";
import { doc, onSnapshot } from "https://www.gstatic.com/firebasejs/11.0.1/firebase-firestore.js";

const elSocialProofText = document.getElementById("social-proof-text");

let redirecionando = false;
let socialProofIniciado = false;

function irParaVencedores() {
  if (redirecionando) return;
  redirecionando = true;
  window.location.replace("./vencedores.html");
}

function revelarCapa() {
  document.body.classList.remove("auth-checking");
}

// ==================================================
// 1. SOCIAL PROOF DINÂMICO (Firestore: meta/estatisticas)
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
          elSocialProofText.textContent = "Votação encerrada!";
        } else if (total === 1) {
          elSocialProofText.textContent = "1 amigo votou • Confira o resultado!";
        } else {
          elSocialProofText.textContent = `${total} amigos votaram • Confira o resultado!`;
        }
      } else {
        elSocialProofText.textContent = "Votação encerrada • Confira os vencedores!";
      }
    },
    (error) => {
      console.warn("Não foi possível ler meta/estatisticas:", error.code);
      elSocialProofText.textContent = "Votação encerrada • Confira os vencedores!";
    }
  );
}

// ==================================================
// 2. CONTROLE DE SESSÃO:
//    Deslogado -> vê a home de "Votações Encerradas"
//    Logado    -> redireciona direto para vencedores.html
// ==================================================
onAuthStateChanged(
  auth,
  (user) => {
    if (user) {
      irParaVencedores();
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
    irParaVencedores();
  }
});