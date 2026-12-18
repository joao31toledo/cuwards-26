import { auth } from "./firebase-config.js";
import { onAuthStateChanged } from "https://www.gstatic.com/firebasejs/11.0.1/firebase-auth.js";

let redirecionando = false;

function irParaCapa() {
  if (redirecionando) return;
  redirecionando = true;
  window.location.replace("./index.html");
}

onAuthStateChanged(
  auth,
  (user) => {
    if (!user) {
      irParaCapa();
      return;
    }

    document.body.classList.remove("auth-checking");
  },
  (error) => {
    console.error("Erro ao verificar sessão em votar.html:", error.code, error.message);
    irParaCapa();
  }
);

window.addEventListener("pageshow", (event) => {
  if (event.persisted && !auth.currentUser) {
    irParaCapa();
  }
});