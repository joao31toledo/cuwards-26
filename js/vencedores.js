(() => {
  const DATA_URL = "./data/vencedores.json";
  const FALLBACK_TROPHY = "img/trofeu-pumbinha.jpg";

  const elLoading = document.getElementById("state-loading");
  const elError = document.getElementById("state-error");
  const elErrorText = document.getElementById("state-error-text");
  const elRetry = document.getElementById("btn-retry");

  const elStage = document.getElementById("stage-slides");
  const elOverview = document.getElementById("stage-overview");
  const elOverviewGrid = document.getElementById("overview-grid");
  const elToggleOverview = document.getElementById("btn-toggle-overview");

  const elCounter = document.getElementById("slide-counter");
  const elProgress = document.getElementById("progress-fill");

  const elSlide = document.getElementById("winner-slide");
  const elTrophy = document.getElementById("winner-trophy-img");
  const elEyebrow = document.getElementById("winner-eyebrow");
  const elCategory = document.getElementById("winner-category");
  const elChampLabel = document.getElementById("champion-label");
  const elChampName = document.getElementById("champion-name");
  const elChampCaption = document.getElementById("champion-caption");
  const elChampPercent = document.getElementById("champion-percent");

  const elPrev = document.getElementById("btn-prev");
  const elNext = document.getElementById("btn-next");
  const elDots = document.getElementById("winners-dots");

  let categorias = [];
  let indiceAtual = 0;
  let modoVisaoGeral = false;
  let touchStartX = 0;
  let touchStartY = 0;

  function formatarPercentual(valor) {
    if (typeof valor !== "number" || !Number.isFinite(valor)) return null;
    const formatado = valor.toFixed(1).replace(".", ",").replace(/,0$/, "");
    return `${formatado}%`;
  }

  function definirTrofeu(imgEl, caminho, altText) {
    imgEl.alt = altText;
    const origem = typeof caminho === "string" && caminho.trim() ? caminho.trim() : FALLBACK_TROPHY;

    imgEl.onerror = () => {
      imgEl.onerror = null;
      if (imgEl.getAttribute("src") !== FALLBACK_TROPHY) {
        imgEl.src = FALLBACK_TROPHY;
      }
    };

    imgEl.src = origem;
  }

  function indicePeloHash() {
    const hash = window.location.hash.replace(/^#/, "").trim();
    if (!hash) return 0;
    const found = categorias.findIndex((c) => c.id === hash);
    return found >= 0 ? found : 0;
  }

  function renderDots() {
    elDots.innerHTML = "";
    categorias.forEach((cat, idx) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "winners-dot";
      btn.setAttribute("aria-label", `Ir para ${cat.nome}`);
      btn.addEventListener("click", () => {
        if (modoVisaoGeral) alternarVisaoGeral(false);
        irParaSlide(idx);
      });
      elDots.appendChild(btn);
    });
  }

  function renderOverview() {
    elOverviewGrid.innerHTML = "";
    categorias.forEach((cat, idx) => {
      const card = document.createElement("button");
      card.type = "button";
      card.className = "overview-card";
      card.addEventListener("click", () => {
        alternarVisaoGeral(false);
        irParaSlide(idx);
      });

      const img = document.createElement("img");
      img.className = "overview-thumb";
      img.loading = "lazy";
      definirTrofeu(img, cat.trofeu, `Troféu de ${cat.campeao?.nome || cat.nome}`);

      const body = document.createElement("div");
      body.className = "overview-body";

      const catLabel = document.createElement("span");
      catLabel.className = "overview-cat";
      catLabel.textContent = cat.nome;

      const winnerLabel = document.createElement("span");
      winnerLabel.className = "overview-winner";
      winnerLabel.textContent = cat.campeao?.nome || "A revelar";

      body.appendChild(catLabel);
      body.appendChild(winnerLabel);

      const pct = formatarPercentual(cat.campeao?.percentual);
      if (pct) {
        const pctEl = document.createElement("span");
        pctEl.className = "overview-pct";
        pctEl.textContent = `${pct} dos votos`;
        body.appendChild(pctEl);
      }

      card.appendChild(img);
      card.appendChild(body);
      elOverviewGrid.appendChild(card);
    });
  }

  function alternarVisaoGeral(abrir) {
    modoVisaoGeral = abrir;
    elStage.hidden = abrir;
    elOverview.hidden = !abrir;
    elToggleOverview.setAttribute("aria-pressed", String(abrir));
    elToggleOverview.textContent = abrir ? "Voltar aos slides" : "Ver todos";
    elCounter.textContent = abrir
      ? `${categorias.length} categorias`
      : `${indiceAtual + 1} / ${categorias.length}`;
  }

  function irParaSlide(idx, atualizarHash = true) {
    if (!categorias.length) return;
    indiceAtual = Math.max(0, Math.min(idx, categorias.length - 1));
    const cat = categorias[indiceAtual];

    elSlide.classList.remove("is-animating");
    void elSlide.offsetWidth;
    elSlide.classList.add("is-animating");

    definirTrofeu(elTrophy, cat.trofeu, `Troféu de ${cat.campeao?.nome || "campeão"} — ${cat.nome}`);

    elEyebrow.textContent = `CATEGORIA SECUNDÁRIA • ${indiceAtual + 1} DE ${categorias.length}`;
    elCategory.textContent = cat.nome;
    elChampLabel.textContent = cat.rotuloCampeao || "Campeão";
    elChampName.textContent = cat.campeao?.nome || "A revelar";

    if (cat.campeao?.legenda) {
      elChampCaption.textContent = cat.campeao.legenda;
      elChampCaption.hidden = false;
    } else {
      elChampCaption.textContent = "";
      elChampCaption.hidden = true;
    }

    const pctCampeao = formatarPercentual(cat.campeao?.percentual);
    if (pctCampeao) {
      elChampPercent.textContent = `${pctCampeao} dos votos`;
      elChampPercent.hidden = false;
    } else {
      elChampPercent.textContent = "";
      elChampPercent.hidden = true;
    }

    elCounter.textContent = `${indiceAtual + 1} / ${categorias.length}`;
    elProgress.style.width = `${((indiceAtual + 1) / categorias.length) * 100}%`;

    elPrev.disabled = indiceAtual === 0;
    elNext.textContent = indiceAtual === categorias.length - 1 ? "Ver resumo →" : "Próximo →";

    Array.from(elDots.children).forEach((dot, dotIdx) => {
      dot.classList.toggle("is-active", dotIdx === indiceAtual);
      dot.setAttribute("aria-current", dotIdx === indiceAtual ? "true" : "false");
    });

    if (atualizarHash && cat.id) {
      const novoHash = `#${cat.id}`;
      if (window.location.hash !== novoHash) {
        history.replaceState(null, "", novoHash);
      }
    }
  }

  function avancar() {
    if (indiceAtual < categorias.length - 1) {
      irParaSlide(indiceAtual + 1);
    } else {
      alternarVisaoGeral(true);
    }
  }

  function voltar() {
    if (indiceAtual > 0) {
      irParaSlide(indiceAtual - 1);
    }
  }

  elPrev.addEventListener("click", voltar);
  elNext.addEventListener("click", avancar);
  elToggleOverview.addEventListener("click", () => alternarVisaoGeral(!modoVisaoGeral));
  elRetry.addEventListener("click", carregarDados);

  document.addEventListener("keydown", (event) => {
    if (!categorias.length) return;

    if (event.key === "Escape" && modoVisaoGeral) {
      alternarVisaoGeral(false);
      return;
    }

    if (elStage.hidden || modoVisaoGeral) return;

    const tag = event.target?.tagName;
    if (tag === "BUTTON" || tag === "A" || tag === "INPUT" || tag === "TEXTAREA") {
      if (event.key === " ") return;
    }

    if (event.key === "ArrowRight" || event.key === " ") {
      event.preventDefault();
      avancar();
    } else if (event.key === "ArrowLeft") {
      event.preventDefault();
      voltar();
    } else if (event.key === "Home") {
      event.preventDefault();
      irParaSlide(0);
    } else if (event.key === "End") {
      event.preventDefault();
      irParaSlide(categorias.length - 1);
    }
  });

  window.addEventListener("hashchange", () => {
    if (!categorias.length) return;
    const novoIndice = indicePeloHash();
    if (modoVisaoGeral) alternarVisaoGeral(false);
    irParaSlide(novoIndice, false);
  });

  elSlide.addEventListener(
    "touchstart",
    (event) => {
      touchStartX = event.changedTouches[0].clientX;
      touchStartY = event.changedTouches[0].clientY;
    },
    { passive: true }
  );

  elSlide.addEventListener(
    "touchend",
    (event) => {
      const dx = event.changedTouches[0].clientX - touchStartX;
      const dy = event.changedTouches[0].clientY - touchStartY;
      if (Math.abs(dx) > 55 && Math.abs(dx) > Math.abs(dy) * 1.4) {
        if (dx < 0) avancar();
        else voltar();
      }
    },
    { passive: true }
  );

  async function carregarDados() {
    elError.hidden = true;
    elLoading.hidden = false;
    elStage.hidden = true;
    elOverview.hidden = true;
    elCounter.textContent = "0 / 0";
    elProgress.style.width = "0%";
    modoVisaoGeral = false;
    elToggleOverview.setAttribute("aria-pressed", "false");
    elToggleOverview.textContent = "Ver todos";

    try {
      const resp = await fetch(DATA_URL, { cache: "no-store" });
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
      const json = await resp.json();
      categorias = Array.isArray(json?.categorias) ? json.categorias : [];
      if (!categorias.length) throw new Error("Lista de categorias vazia.");

      renderDots();
      renderOverview();

      elLoading.hidden = true;
      elStage.hidden = false;
      irParaSlide(indicePeloHash(), false);
    } catch (err) {
      console.error("Erro ao carregar vencedores:", err);
      elLoading.hidden = true;
      elErrorText.textContent = "Verifique se o arquivo data/vencedores.json existe e está com JSON válido.";
      elError.hidden = false;
    }
  }

  carregarDados();
})();