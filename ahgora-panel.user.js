// ==UserScript==
// @name         Ahgora — Painel Inteligente Local
// @namespace    https://github.com/jonathanfiss
// @version      2.8.0
// @description  Painel inteligente local para Ahgora
// @author       Jonathan Fiss

// @match https://mirror.app.ahgora.com.br/*
// @match https://app.ahgora.com.br/*

// @grant        GM_notification
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM_addValueChangeListener
// @grant        GM_openInTab
// @run-at       document-idle

// @downloadURL  https://github.com/jonathanfiss/js.controle-ponto-Ahgora/raw/refs/heads/master/ahgora-panel.user.js
// @updateURL    https://github.com/jonathanfiss/js.controle-ponto-Ahgora/raw/refs/heads/master/ahgora-panel.user.js

// ==/UserScript==

(function () {
  "use strict";

  /* =========================================================
       CONFIG — todas as constantes, sem magic numbers
    ========================================================= */

  const CONFIG = {
    // Jornada
    CARGA_DIARIA: 8 * 60, // minutos
    MAX_HORAS_DIA: 10 * 60,
    MAX_HORAS_TURNO: 6 * 60,
    AVISO_TURNO: 30,
    AVISO_DIA: 30,
    INTERVALO_MINIMO: 30,
    INTERVALO_MAXIMO: 3 * 60 + 30, // CLT: máximo 3h30
    DESCANSO_MINIMO: 11 * 60, // interjornada mínima
    TOLERANCIA: 10, // minutos — saldo dentro desse intervalo é zerado
    // Sistema
    AUTO_REFRESH_MIN: 15,
    VERSAO: "2.8.0",
    SCHEMA_VERSION: 1,
    DEBUG_NOTIF: false, // true → mostra painel de testes de notificação no UI
    // URLs
    URL_REFRESH: "https://app.ahgora.com.br/externo/mirror",
    BATIDA_URL: "https://app.ahgora.com.br/novabatidaonline/",
    NOTIFICACOES: {
      h6: [10, 5, 4, 3, 2, 1],
      h8: [10, 5, 4, 3, 2, 1],
      h10: [10, 5, 4, 3, 2, 1],
      ideal: [5, 1],
      // Lembretes de entrada: dispara N minutos antes do horário padrão de entrada
      // Ajuste HORARIO_ENTRADA_PADRAO para o seu horário de trabalho
      HORARIO_ENTRADA_PADRAO: "09:00", // "HH:MM" — usado como ancoragem do lembrete de entrada
      entrada: [15, 10, 5, 0], // avisar 15 e 5 minutos antes da entrada
      // Lembrete de almoço — OPCIONAL
      // Preencha "HH:MM" para ativar; deixe '' (vazio) para desativar
      HORARIO_ALMOCO: "12:00", // ex.: '12:00'
      almoco: [5, 0], // minutos antes do horário (0 = na hora)
      // Lembrete de retorno do almoço — OPCIONAL
      // Minutos após a SAÍDA para o almoço em que avisa para lançar o retorno.
      // 0 (ou vazio) desativa.
      RETORNO_ALMOCO_APOS_MIN: 70,
      // Notificação "ao vivo" do almoço: atualiza a janela de retorno a cada N min
      // até a saída ser batida (0 desativa). Para após MAX_MIN.
      ALMOCO_ATUALIZAR_MIN: 5,
      ALMOCO_ATUALIZAR_MAX_MIN: 120,
      // Enquanto o aviso de almoço estiver ativo, recarrega o espelho a cada N min
      ALMOCO_REFRESH_MIN: 3,
    },
    // Janela de recuperação de notificações perdidas (ms)
    // Aumentada para cobrir casos de "abri o browser agora"
    NOTIF_RECOVERY_WINDOW_MS: 4 * 60 * 60 * 1000, // 4 horas
    // Memória de batidas: guarda o horário ao clicar em "Registrar ponto" para os
    // cálculos e notificações não dependerem do espelho refletir a batida na hora.
    MEMORIA_BATIDA: {
      ATIVO: true,
      TOLERANCIA_MIN: 2, // batida do espelho a até ±N min da guardada = a mesma
      EXPIRA_MIN: 120, // espelho aberto e a batida não apareceu após N min → descarta e avisa
    },
    // Recarga do espelho logo após registrar a batida em /novabatidaonline/
    RECARGA_POS_BATIDA: {
      ATIVO: true,
      ATRASO_INICIAL_S: 3, // espera após o clique antes de recarregar
      ESPERA_APOS_CARGA_S: 6, // tempo para o espelho renderizar antes de conferir
      RETENTATIVAS_S: [10, 20, 30, 45], // se a batida ainda não apareceu, recarrega de novo
      TEMPO_MAX_S: 180, // desiste após esse tempo
      // Pergunta se quer abrir o espelho quando ele está fechado
      PERGUNTAR_ABRIR_ESPELHO: true,
      ESPELHO_TOLERANCIA_S: 25, // sem sinal de vida por mais que isso = espelho fechado
      ATRASO_AVISO_S: 2, // espera antes de mostrar a pergunta
      AVISO_TIMEOUT_S: 20, // some sozinha após esse tempo (0 = fica até fechar)
    },
    // Sessão expirada / motor reserva
    SESSAO: {
      ATIVO: true,
      ESPERA_S: 60, // espelho sem sinal de vida por esse tempo = alerta
      REPETIR_MIN: 30, // repete o alerta a cada N min enquanto continuar deslogado
    },
    // Resumo do dia na página de registro de ponto
    RESUMO_BATIDA: {
      ATIVO: true,
      DADOS_ANTIGOS_MIN: 20, // sem atualização do espelho há mais que isso = avisa
    },
    // Simulador de férias / aviso de agendamento compulsório
    FERIAS: {
      AVISO_ATIVO: true,
      // Começa a avisar N dias antes do prazo do compulsório (111 dias antes do limite de gozo)
      AVISO_DIAS_ANTES: 15,
    },
    // Banco de horas: com ATIVO=false o saldo é compensado na semana (saída ideal).
    // Com ATIVO=true o painel mostra quando dá para abater/tirar folga.
    BANCO_HORAS: {
      ATIVO: false,
      // Seletor CSS do saldo do banco exibido no topo da página do Ahgora.
      // Vazio = leitura desabilitada (a seção de folgas fica oculta).
      SELETOR: "",
      VALIDADE_H: 72, // saldo lido há mais que isso é considerado velho
      EMENDAS_DIAS: 120, // horizonte para sugerir dias de folga emendados
    },
  };

  // REGRAS aponta para as mesmas constantes de CONFIG — fonte única de verdade
  CONFIG.REGRAS = {
    CARGA_DIARIA: CONFIG.CARGA_DIARIA,
    MAX_DIA: CONFIG.MAX_HORAS_DIA,
    MAX_TURNO: CONFIG.MAX_HORAS_TURNO,
    INTERVALO_MIN: CONFIG.INTERVALO_MINIMO,
    INTERVALO_MAX: CONFIG.INTERVALO_MAXIMO,
    DESCANSO_INTERJORNADA: CONFIG.DESCANSO_MINIMO,
    MAX_DIAS_CONSECUTIVOS: 6,
    ON_CALL_MAX: 24 * 60,
    ON_CALL_DESCANSO: CONFIG.DESCANSO_MINIMO,
  };

  /* =========================================================
       ConfigUsuario — ajustes feitos pelo painel (⚙️ Configurações),
       salvos no Tampermonkey e aplicados por cima do CONFIG
    ========================================================= */

  const ConfigUsuario = {
    KEY: "ahg_config_user",
    // chave → caminho no CONFIG, tipo e rótulo do formulário
    CAMPOS: [
      { k: "entrada", path: ["NOTIFICACOES", "HORARIO_ENTRADA_PADRAO"], tipo: "hora", rotulo: "Horário de entrada" },
      { k: "entradaAvisos", path: ["NOTIFICACOES", "entrada"], tipo: "lista", rotulo: "Lembrete de entrada (min antes)" },
      { k: "almoco", path: ["NOTIFICACOES", "HORARIO_ALMOCO"], tipo: "hora", vazio: true, rotulo: "Horário de almoço (vazio = sem lembrete)" },
      { k: "almocoAvisos", path: ["NOTIFICACOES", "almoco"], tipo: "lista", rotulo: "Lembrete de almoço (min antes)" },
      { k: "retornoAlmoco", path: ["NOTIFICACOES", "RETORNO_ALMOCO_APOS_MIN"], tipo: "num", min: 0, max: 240, rotulo: "Lembrar retorno do almoço após (min, 0 = desliga)" },
      { k: "saidaAvisos", path: ["NOTIFICACOES", "h8"], tipo: "lista", espelhar: [["NOTIFICACOES", "h6"], ["NOTIFICACOES", "h10"]], rotulo: "Avisos antes de 6h/8h/10h (min)" },
      { k: "tolerancia", path: ["TOLERANCIA"], tipo: "num", min: 0, max: 60, rotulo: "Tolerância do saldo (± min)" },
      { k: "refresh", path: ["AUTO_REFRESH_MIN"], tipo: "num", min: 5, max: 120, rotulo: "Recarregar o espelho a cada (min)" },
      { k: "feriasAviso", path: ["FERIAS", "AVISO_DIAS_ANTES"], tipo: "num", min: 1, max: 60, rotulo: "Avisar compulsório de férias com (dias de antecedência)" },
      {
        k: "bancoHoras",
        path: ["BANCO_HORAS", "ATIVO"],
        tipo: "bool",
        rotulo: "Tenho banco de horas",
        ajuda:
          "Desligado: o saldo é compensado na semana (saída ideal). Ligado: mostra quando dá para abater o banco ou tirar folga. A seção só aparece quando o saldo do banco puder ser lido do topo da página (leitura ainda não configurada).",
      },
    ],

    _get(path) {
      return path.reduce((o, k) => o?.[k], CONFIG);
    },
    _set(path, v) {
      const last = path[path.length - 1];
      const alvo = path.slice(0, -1).reduce((o, k) => o[k], CONFIG);
      alvo[last] = v;
    },

    // Valida e normaliza um valor vindo do formulário; null = inválido
    normalizar(campo, bruto) {
      if (campo.tipo === "bool") return bruto === true || bruto === "true";
      const s = String(bruto ?? "").trim();
      if (campo.tipo === "hora") {
        if (!s) return campo.vazio ? "" : null;
        return /^([01]\d|2[0-3]):[0-5]\d$/.test(s) ? s : null;
      }
      if (campo.tipo === "num") {
        const n = Number(s);
        if (!Number.isFinite(n) || n < campo.min || n > campo.max) return null;
        return Math.round(n);
      }
      if (campo.tipo === "lista") {
        if (!s) return [];
        const nums = s.split(/[,;\s]+/).filter(Boolean).map(Number);
        if (nums.some((n) => !Number.isFinite(n) || n < 0 || n > 240)) return null;
        return [...new Set(nums.map(Math.round))].sort((a, b) => b - a);
      }
      return null;
    },

    carregar() {
      try {
        const raw = GM_getValue(this.KEY, null);
        const o = typeof raw === "string" ? JSON.parse(raw) : raw;
        return o && typeof o === "object" ? o : {};
      } catch {
        return {};
      }
    },

    aplicar(valores = this.carregar()) {
      this.CAMPOS.forEach((c) => {
        if (!(c.k in valores)) return;
        const bruto = valores[c.k];
        const v = this.normalizar(c, Array.isArray(bruto) ? bruto.join(",") : bruto);
        if (v === null) return;
        this._set(c.path, v);
        (c.espelhar || []).forEach((p) => this._set(p, Array.isArray(v) ? [...v] : v));
      });
    },

    salvar(valores) {
      try {
        GM_setValue(this.KEY, JSON.stringify(valores));
      } catch {
        /* silent */
      }
      this.aplicar(valores);
    },
  };
  // Valores do script (antes dos ajustes do usuário), para "restaurar padrão"
  ConfigUsuario.PADRAO = Object.fromEntries(
    ConfigUsuario.CAMPOS.map((c) => [c.k, JSON.parse(JSON.stringify(ConfigUsuario._get(c.path)))]),
  );
  ConfigUsuario.aplicar();

  /* =========================================================
   MirrorBeat — sinal de vida do espelho. O iframe do espelho
   grava o horário a cada 5s; a página de batida lê para saber
   se o espelho está aberto.
========================================================= */

  const MirrorBeat = {
    KEY: "ahg_mirror_alive",

    beat() {
      try {
        GM_setValue(this.KEY, Date.now());
      } catch {
        /* silent */
      }
    },

    isOpen() {
      try {
        const ts = Number(GM_getValue(this.KEY, 0)) || 0;
        const tolMs =
          (CONFIG.RECARGA_POS_BATIDA?.ESPELHO_TOLERANCIA_S || 25) * 1000;
        return Date.now() - ts < tolMs;
      } catch {
        return true; // na dúvida, não incomoda
      }
    },
  };

  /* =========================================================
   PunchSignal — roda na página de batida (/novabatidaonline/).
   Detecta a confirmação do ponto e avisa o espelho (outra aba).
  ========================================================= */

  const PunchSignal = {
    KEY: "ahg_punch_signal",

    attach() {
      // Captura (3º argumento true) para não depender de stopPropagation do React
      document.addEventListener(
        "click",
        (e) => {
          const btn = e.target.closest?.("button");
          if (!btn) return;
          if (btn.textContent.trim().toLowerCase() !== "registrar ponto")
            return;

          // Só o botão do modal de confirmação
          const modal = btn.closest('[role="presentation"]');
          if (
            !modal ||
            !/confirme seu registro de ponto/i.test(modal.textContent)
          )
            return;

          this.send();
        },
        true,
      );
      console.log("[AHGORA PANEL] monitorando registro de ponto nesta página");
    },

    send() {
      // Guarda o horário já no clique: cálculos e notificações não esperam o espelho
      try {
        const t = PunchMemory.registrar();
        if (t) console.log(`[AHGORA PANEL] batida ${t} guardada na memória`);
        // mostra a batida no "Resumo do dia" desta página na hora
        setTimeout(() => {
          try {
            PunchSummary.render();
          } catch {
            /* silent */
          }
        }, 100);
      } catch (e) {
        console.warn("[AHGORA PANEL] falha ao guardar batida:", e);
      }
      try {
        GM_setValue(this.KEY, {
          ts: Date.now(),
          nonce: Math.random().toString(36).slice(2),
        });
        console.log(
          "[AHGORA PANEL] ponto registrado → sinal enviado ao espelho",
        );
      } catch (e) {
        console.warn("[AHGORA PANEL] falha ao enviar sinal:", e);
      }
      this.verificarEspelho();
    },

    // Se o espelho não está aberto, pergunta se quer abri-lo
    verificarEspelho() {
      const cfg = CONFIG.RECARGA_POS_BATIDA;
      if (!cfg?.PERGUNTAR_ABRIR_ESPELHO) return;
      if (MirrorBeat.isOpen()) return;
      setTimeout(() => this.perguntarAbrir(), (cfg.ATRASO_AVISO_S ?? 2) * 1000);
    },

    abrirEspelho() {
      try {
        if (typeof GM_openInTab === "function") {
          GM_openInTab(CONFIG.URL_REFRESH, { active: true, insert: true });
          return;
        }
      } catch {
        /* cai no window.open */
      }
      window.open(CONFIG.URL_REFRESH, "_blank");
    },

    perguntarAbrir() {
      if (typeof GM_notification !== "function") return;
      const cfg = CONFIG.RECARGA_POS_BATIDA;
      GM_notification({
        title: "✅ Ponto enviado — abrir o espelho?",
        text: "O espelho não está aberto. Clique aqui para abri-lo e conferir sua batida.",
        timeout: (cfg.AVISO_TIMEOUT_S ?? 20) * 1000,
        onclick: () => this.abrirEspelho(),
      });
    },
  };

  /* =========================================================
   PunchSummary — cartão "Resumo do dia" na página de registro
   de ponto. Lê o estado publicado pelo espelho (SharedStore).
========================================================= */

  const PunchSummary = {
    STATE_KEY: "ahg_shared_state",
    LS_COLLAPSED: "ahg_summary_collapsed",
    _el: null,

    init() {
      if (!CONFIG.RESUMO_BATIDA?.ATIVO) return;
      if (document.getElementById("ahg-summary")) return;

      this.injectCSS();
      const el = document.createElement("div");
      el.id = "ahg-summary";
      document.body.appendChild(el);
      this._el = el;
      this.render();

      Ticker.on(30000, () => this.render()); // atualiza o tempo trabalhado ao vivo
      try {
        // atualiza assim que o espelho publicar dados novos
        GM_addValueChangeListener(this.STATE_KEY, () => this.render());
        // e logo após você confirmar a batida (mostra "aguardando o espelho")
        GM_addValueChangeListener(PunchSignal.KEY, () =>
          setTimeout(() => this.render(), 300),
        );
      } catch {
        /* sem listener: o Ticker cobre */
      }
    },

    _esc(s) {
      return String(s).replace(
        /[&<>"]/g,
        (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c],
      );
    },

    _isCollapsed() {
      try {
        const v = localStorage.getItem(this.LS_COLLAPSED);
        if (v === null) return window.innerWidth < 600;
        return v === "1";
      } catch {
        return false;
      }
    },

    _abrirEspelho() {
      try {
        PunchSignal.abrirEspelho();
      } catch {
        window.open(CONFIG.URL_REFRESH, "_blank");
      }
    },

    render() {
      const el = this._el;
      if (!el) return;

      const collapsed = this._isCollapsed();
      const hoje = new Date();
      const dataTxt = `${DataHelper.DIAS_SEMANA_CURTO[hoje.getDay()]} ${String(hoje.getDate()).padStart(2, "0")}/${String(hoje.getMonth() + 1).padStart(2, "0")}`;

      el.innerHTML = `
        <div class="ahg-sum-tit" id="ahg-sum-toggle">📋 Resumo do dia<small>${dataTxt} ${collapsed ? "▸" : "▾"}</small></div>
        ${collapsed ? "" : `<div class="ahg-sum-body">${this._corpo()}</div>`}
      `;

      el.querySelector("#ahg-sum-toggle").onclick = () => {
        try {
          localStorage.setItem(this.LS_COLLAPSED, collapsed ? "0" : "1");
        } catch {
          /* silent */
        }
        this.render();
      };
      el.querySelector("#ahg-sum-open")?.addEventListener("click", () =>
        this._abrirEspelho(),
      );
    },

    _corpo() {
      const cfg = CONFIG.RESUMO_BATIDA;
      let st = SharedStore.get(this.STATE_KEY, null);
      const espelhoAberto = MirrorBeat.isOpen();
      const btnEspelho = `<button class="ahg-sum-btn" id="ahg-sum-open">Abrir espelho</button>`;
      const temDadosHoje =
        st && st.date === todayDateStr() && Array.isArray(st.batidas);
      const memoria = PunchMemory.pendentesHoje();

      // Sem dados de hoje
      if (!temDadosHoje) {
        // ...mas com batidas guardadas no clique: monta o resumo só com elas
        if (memoria.length) st = { date: todayDateStr(), batidas: [], updatedAt: 0, frozen: false };
        else
          return espelhoAberto
            ? `<div class="ahg-sum-aviso">Aguardando o espelho carregar os dados de hoje…</div>`
            : `<div class="ahg-sum-aviso">Ainda sem dados de hoje.<br>Abra o espelho para sincronizar.</div>${btnEspelho}`;
      }

      // Batidas do espelho + as enviadas que ele ainda não mostra
      const { batidas, pendentes: pendMem } = PunchMemory.merge(todayDateStr(), st.batidas);
      const memMin = pendMem.map((t) => Hora.toMin(t));
      const frozen = pendMem.length
        ? batidas.length >= 4 && batidas.length % 2 === 0
        : !!st.frozen;
      const manMin = (st.manuais || []).map((t) => Hora.toMin(t));
      const NOMES = ["Entrada", "Saída almoço", "Retorno almoço", "Saída"];
      const R = (l, v, c = "", vc = "") =>
        `<div class="ahg-sum-row ${c}"><span class="ahg-sum-lbl">${l}</span><span class="ahg-sum-val ${vc}">${v}</span></div>`;

      let html = "";

      // ── Status de sincronização ─────────────────────────────────────
      const upd = st.updatedAt || 0;
      const hhmm = new Date(upd).toTimeString().slice(0, 5);
      let sig = null;
      try {
        sig = GM_getValue(PunchSignal.KEY, null);
      } catch {
        /* silent */
      }
      const pendente = sig && sig.ts > upd && Date.now() - sig.ts < 180000;
      const idadeMin = (Date.now() - upd) / 60000;

      let aviso = "";
      if (pendente) {
        aviso = espelhoAberto
          ? "⏳ Aguardando o espelho registrar a batida…"
          : "⏳ Batida enviada — abra o espelho para atualizar o resumo.";
      } else if (!espelhoAberto && idadeMin > cfg.DADOS_ANTIGOS_MIN) {
        aviso = `Dados das ${hhmm} — abra o espelho para atualizar.`;
      }
      if (aviso) {
        html += `<div class="ahg-sum-aviso">${aviso}</div>`;
        if (!espelhoAberto) html += btnEspelho;
      }

      // ── Situação e batidas ──────────────────────────────────────────
      const estado = frozen
        ? "🛫 Encerrado"
        : Jornada.resolverEstado(batidas).label;
      html += R("Situação", estado);

      html += `<div class="ahg-sum-sec">Batidas</div>`;
      if (!batidas.length) {
        html += `<div class="ahg-sum-aviso">Nenhuma batida registrada hoje.</div>`;
      }
      batidas.forEach((t, i) => {
        const man = manMin.includes(Hora.toMin(t))
          ? '<span class="ahg-sum-man" title="Batida manual (local)">✎</span>'
          : memMin.includes(Hora.toMin(t))
            ? '<span class="ahg-sum-man" title="Enviada agora — aguardando o espelho">⏳</span>'
            : "";
        html += R(NOMES[i] || `Batida ${i + 1}`, `${this._esc(t)}${man}`);
      });
      if (!frozen && batidas.length < NOMES.length) {
        html += `<div class="ahg-sum-prox">Próxima: ${NOMES[batidas.length]}</div>`;
      }

      // ── Totais do dia ───────────────────────────────────────────────
      if (batidas.length) {
        const trabalhado = Jornada.calcularTrabalhado(batidas);
        const saldoDia = trabalhado - CONFIG.CARGA_DIARIA;
        html += `<div class="ahg-sum-sec">Hoje</div>`;
        html += R(
          "Trabalhado",
          Hora.fmtMin(trabalhado),
          "",
          trabalhado >= CONFIG.CARGA_DIARIA ? "pos" : "warn",
        );
        html += R(
          "Saldo do dia",
          Hora.fmtMin(saldoDia),
          "",
          saldoDia >= 0 ? "pos" : "neg",
        );
      }

      // ── Saídas previstas (dia em andamento) ─────────────────────────
      if (!frozen && batidas.length) {
        const s = Jornada.calcularSaidas(batidas, Number(st.saldoCompensar) || 0);
        const linhas = [
          s.h6 !== null &&
            R("⚠️ 6h (limite turno)", Hora.fmtHour(s.h6), "warn", "warn"),
          s.h8 !== null && R("✅ 8h (meta)", Hora.fmtHour(s.h8), "ok", "pos"),
          s.saidaIdeal !== null &&
            R("🏆 Saída ideal", Hora.fmtHour(s.saidaIdeal)),
          s.h10 !== null &&
            R("⛔ 10h (limite dia)", Hora.fmtHour(s.h10), "danger", "neg"),
        ]
          .filter(Boolean)
          .join("");
        if (linhas)
          html += `<div class="ahg-sum-sec">Saídas previstas</div>${linhas}`;
      }

      // ── Intervalo e descanso ────────────────────────────────────────
      const iv = Jornada.calcularIntervalo(batidas);
      if (iv.retornoMinimo) {
        html += `<div class="ahg-sum-sec">Intervalo</div>`;
        html += R("⏳ Retorno mínimo", Hora.fmtHour(iv.retornoMinimo));
        html += R(
          "⚠️ Retorno máximo",
          Hora.fmtHour(iv.retornoMaximo),
          "warn",
          "warn",
        );
      }
      const d11 = Jornada.calcularDescanso(batidas);
      if (d11) html += R("🛌 Retorne após (11h)", Hora.fmtHour(d11));

      // ── Saldo: banco de horas (quando ativo e lido) ou mensal ──────
      const bancoInfo = BancoHoras.saldo();
      if (bancoInfo) {
        html += `<div class="ahg-sum-sec">Saldo</div>`;
        html += R("🏦 Banco de horas", Hora.fmtMin(bancoInfo.min), "", bancoInfo.min >= 0 ? "pos" : "neg");
      } else if (typeof st.saldoMes === "number") {
        html += `<div class="ahg-sum-sec">Saldo</div>`;
        html += R("Mensal", Hora.fmtMin(st.saldoMes), "", st.saldoMes >= 0 ? "pos" : "neg");
      }

      html += `<div class="ahg-sum-foot">Atualizado ${hhmm}</div>`;
      return html;
    },

    injectCSS() {
      if (document.getElementById("ahg-summary-css")) return;
      const style = document.createElement("style");
      style.id = "ahg-summary-css";
      style.textContent = `
        #ahg-summary{
            position:fixed;bottom:16px;right:16px;z-index:1000;width:270px;
            background:#0f0f1e;border:1px solid #252545;border-radius:14px;
            color:#dde;font-family:'Segoe UI',sans-serif;font-size:12px;
            box-shadow:0 8px 40px rgba(0,0,0,.45);overflow:hidden;
        }
        .ahg-sum-tit{
            display:flex;align-items:center;gap:6px;cursor:pointer;user-select:none;
            background:linear-gradient(135deg,#3b2d82,#1e1b4b);color:#b9a9ff;
            font-weight:700;font-size:11px;letter-spacing:1.2px;text-transform:uppercase;
            padding:9px 12px;
        }
        .ahg-sum-tit small{margin-left:auto;opacity:.75;font-weight:600;letter-spacing:0;text-transform:none;}
        .ahg-sum-body{
            padding:8px 10px 10px;display:flex;flex-direction:column;gap:4px;
            max-height:60vh;overflow-y:auto;
        }
        .ahg-sum-row{
            display:flex;justify-content:space-between;align-items:center;
            padding:4px 8px;border-radius:7px;
            background:rgba(100,100,255,.1);border-left:3px solid #7878ff;
        }
        .ahg-sum-row.ok{background:rgba(61,220,132,.1);border-color:#3ddc84;}
        .ahg-sum-row.warn{background:rgba(255,165,0,.12);border-color:orange;}
        .ahg-sum-row.danger{background:rgba(255,60,60,.14);border-color:#ff4444;}
        .ahg-sum-lbl{color:#9a9ac0;font-size:11.5px;}
        .ahg-sum-val{font-weight:700;font-size:13px;color:#b9a9ff;text-align:right;}
        .ahg-sum-val.pos{color:#3ddc84;}
        .ahg-sum-val.neg{color:#ff6b6b;}
        .ahg-sum-val.warn{color:orange;}
        .ahg-sum-sec{
            font-size:10px;letter-spacing:1px;text-transform:uppercase;
            color:#6a6a90;padding:5px 0 1px;font-weight:700;
        }
        .ahg-sum-aviso{
            font-size:11.5px;color:#ffb347;padding:5px 8px;border-radius:7px;
            background:rgba(255,165,0,.1);
        }
        .ahg-sum-prox{font-size:11px;color:#7880aa;padding:0 8px;font-style:italic;}
        .ahg-sum-man{color:#ffb347;margin-left:4px;}
        .ahg-sum-foot{font-size:10px;font-weight:700;color:#555880;text-align:right;padding-top:4px;}
        .ahg-sum-btn{
            background:#3b2d82;color:#fff;border:none;border-radius:6px;
            padding:6px 10px;cursor:pointer;font-size:12px;
        }
        .ahg-sum-btn:hover{background:#4a3faf;}
        .ahg-sum-body::-webkit-scrollbar{width:8px;}
        .ahg-sum-body::-webkit-scrollbar-thumb{background:#444466;border-radius:10px;}
        @media (max-width:600px){
            #ahg-summary{width:calc(100% - 24px);right:12px;bottom:12px;}
        }
      `;
      document.head.appendChild(style);
    },
  };

  /* =========================================================
   SessionGuard — avisa quando a sessão do Ahgora expirou
   (página de login ou espelho que não está carregando).
========================================================= */

  const SessionGuard = {
    KEY: "ahg_session_alert_ts",
    _loadedAt: Date.now(),

    isLoginPage() {
      return !!document.querySelector('input[type="password"]');
    },

    naPaginaEspelho() {
      return location.pathname.includes("/externo/mirror");
    },

    check() {
      const cfg = CONFIG.SESSAO;
      if (!cfg?.ATIVO) return;
      if (location.pathname.includes("/novabatidaonline")) return; // espelho fechado ali é normal
      if (MirrorBeat.isOpen()) return; // espelho ativo = sessão ok

      const login = this.isLoginPage();
      if (!login && !this.naPaginaEspelho()) return; // outras páginas: não alerta

      const upS = (Date.now() - this._loadedAt) / 1000;
      if (upS < (login ? 8 : cfg.ESPERA_S)) return; // dá tempo da página carregar

      const last = Number(GM_getValue(this.KEY, 0)) || 0;
      if (Date.now() - last < cfg.REPETIR_MIN * 60000) return;
      try {
        GM_setValue(this.KEY, Date.now());
      } catch {
        /* silent */
      }

      this.alertar();
    },

    alertar() {
      if (!document.title.startsWith("🔒"))
        document.title = `🔒 ${document.title}`;
      if (typeof GM_notification !== "function") return;
      GM_notification({
        title: "🔒 Ahgora: sessão expirada",
        text: "O painel parou de monitorar seu ponto. Faça login novamente para voltar a receber as notificações.",
        timeout: 0, // fica na tela até você fechar
        onclick: () => {
          try {
            window.focus();
          } catch {
            /* silent */
          }
        },
      });
    },
  };

  /* =========================================================
   PunchSync — roda no iframe do espelho. Recebe o sinal,
   recarrega e confere se a batida apareceu (com retentativas).
   Key: "ahg_punch_watch" { date, baseCount, startedAt, attempts, phase, nextAt }
========================================================= */

  const PunchSync = {
    SIGNAL_KEY: "ahg_punch_signal",
    WATCH_KEY: "ahg_punch_watch",
    _since: Date.now(),
    _seen: null,

    // Batidas reais de hoje no espelho (sem as manuais locais)
    contarHoje() {
      const el = document.querySelector(".v-calendar-weekly__day.v-present");
      if (!el) return null;
      return [...el.querySelectorAll(".batida")].filter(
        (x) => !x.classList.contains("prevista"),
      ).length;
    },

    _readSignal() {
      try {
        return GM_getValue(this.SIGNAL_KEY, null);
      } catch {
        return null;
      }
    },

    _loadWatch() {
      try {
        const o = JSON.parse(localStorage.getItem(this.WATCH_KEY) || "null");
        return o && o.date === todayDateStr() ? o : null;
      } catch {
        return null;
      }
    },

    _saveWatch(o) {
      try {
        if (o) localStorage.setItem(this.WATCH_KEY, JSON.stringify(o));
        else localStorage.removeItem(this.WATCH_KEY);
      } catch {
        /* silent */
      }
    },

    init() {
      this._since = Date.now();
      this._seen = this._readSignal()?.nonce ?? null; // ignora sinais antigos

      const handle = (v) => {
        if (!v || v.nonce === this._seen) return;
        if (Date.now() - (v.ts || 0) > 60000) return; // sinal velho demais
        this._seen = v.nonce;
        this.onSignal();
      };

      if (typeof GM_addValueChangeListener === "function") {
        try {
          GM_addValueChangeListener(
            this.SIGNAL_KEY,
            (name, oldV, newV, remote) => {
              if (remote === false) return;
              handle(newV);
            },
          );
          return;
        } catch {
          /* cai no polling */
        }
      }
      Ticker.on(1000, () => handle(this._readSignal())); // fallback por polling
    },

    onSignal() {
      const cfg = CONFIG.RECARGA_POS_BATIDA;
      if (!cfg?.ATIVO) return;
      const now = Date.now();
      console.log("[AHGORA PANEL] sinal de ponto recebido — recarga agendada");
      // A batida já está na memória: atualiza painel e notificações antes da recarga
      setTimeout(() => {
        try {
          render();
        } catch {
          /* silent */
        }
      }, 300);
      this._saveWatch({
        date: todayDateStr(),
        baseCount: this.contarHoje(), // null se o mês de hoje não está visível
        startedAt: now,
        attempts: 0,
        phase: "reload",
        nextAt: now + cfg.ATRASO_INICIAL_S * 1000,
      });
    },

    _reload() {
      STATE.nextRefresh = Date.now() + CONFIG.AUTO_REFRESH_MIN * 60 * 1000;
      window.top.location = CONFIG.URL_REFRESH;
    },

    // Chamado a cada 2s pelo Ticker (roda também em aba oculta)
    tick() {
      const cfg = CONFIG.RECARGA_POS_BATIDA;
      if (!cfg?.ATIVO) return;

      const w = this._loadWatch();
      if (!w) return;

      const now = Date.now();
      if (now - w.startedAt > cfg.TEMPO_MAX_S * 1000) {
        this._saveWatch(null);
        return;
      }
      if (now < w.nextAt) return;

      // Fase 1: recarrega o espelho
      if (w.phase === "reload") {
        w.phase = "verify";
        w.nextAt = 0;
        this._saveWatch(w);
        this._reload();
        return;
      }

      // Fase 2 (após a recarga): confere se a batida apareceu
      if (now - this._since < cfg.ESPERA_APOS_CARGA_S * 1000) return; // deixa renderizar

      const atual = this.contarHoje();
      const apareceu =
        w.baseCount === null || (atual !== null && atual > w.baseCount);

      if (apareceu) {
        console.log("[AHGORA PANEL] batida apareceu no espelho");
        this._saveWatch(null);
        render();
        return;
      }

      w.attempts++;
      const delays = cfg.RETENTATIVAS_S || [];
      if (w.attempts > delays.length) {
        console.log("[AHGORA PANEL] batida não apareceu — desistindo");
        this._saveWatch(null);
        return;
      }

      console.log(
        `[AHGORA PANEL] batida ainda não apareceu — nova tentativa em ${delays[w.attempts - 1]}s`,
      );
      w.phase = "reload";
      w.nextAt = now + delays[w.attempts - 1] * 1000;
      this._saveWatch(w);
    },
  };

  /* =========================================================
       STATE — estado de runtime centralizado
    ========================================================= */

  const STATE = {
    menuRelatorios: false,
    menuDebug: false,
    statusExpandido: false,
    nextRefresh: Date.now() + CONFIG.AUTO_REFRESH_MIN * 60 * 1000,
    dragging: false,
    dragOX: 0,
    dragOY: 0,
    panelMinimized: false,
    notificationsFired: new Map(),
    // Período visível no calendário (pode diferir do mês atual)
    periodoSelecionado: { ano: null, mes: null },
  };

  /* =========================================================
       Utilitários internos
    ========================================================= */

  // Data de hoje como "YYYY-MM-DD" — usada em WorkdayStore, NotifScheduler, checarNotifs
  function todayDateStr() {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  }

  // Converte "HH:MM" → minutos desde meia-noite
  function hmToMin(s) {
    const [h, m] = s.split(":").map(Number);
    return h * 60 + m;
  }

  /* =========================================================
   SharedStore — armazenamento do Tampermonkey, compartilhado
   entre todas as páginas/origens do script (JSON).
========================================================= */

  const SharedStore = {
    get(key, fallback = null) {
      try {
        const raw = GM_getValue(key, null);
        if (raw === null || raw === undefined) return fallback;
        return typeof raw === "string" ? JSON.parse(raw) : raw;
      } catch {
        return fallback;
      }
    },
    set(key, value) {
      try {
        GM_setValue(key, JSON.stringify(value));
        return true;
      } catch {
        return false;
      }
    },
  };

  /* =========================================================
   Leader — evita que duas abas (ex.: login + batida) disparem
   a mesma notificação no modo reserva.
========================================================= */

  const Leader = {
    KEY: "ahg_fallback_leader",
    _id: Math.random().toString(36).slice(2),

    isLeader() {
      const cur = SharedStore.get(this.KEY, null);
      const now = Date.now();
      if (!cur || cur.id === this._id || now - cur.ts > 5000) {
        SharedStore.set(this.KEY, { id: this._id, ts: now });
        return true;
      }
      return false;
    },
  };

  /* =========================================================
   ManualPunches — batidas manuais locais (solicitações que
   não aparecem no espelho). Key: "ahg_manual_punches"
   { "YYYY-MM-DD": [ { time: "HH:MM", createdAt } ] }
========================================================= */

  const ManualPunches = {
    _KEY: "ahg_manual_punches",

    _loadAll() {
      try {
        const o = JSON.parse(localStorage.getItem(this._KEY) || "{}");
        return o && typeof o === "object" ? o : {};
      } catch {
        return {};
      }
    },

    _saveAll(o) {
      try {
        localStorage.setItem(this._KEY, JSON.stringify(o));
      } catch (e) {
        console.warn("[ManualPunches] save failed:", e);
      }
    },

    dateStr(date) {
      return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
    },

    timesFor(dateStr) {
      return (this._loadAll()[dateStr] || []).map((x) => x.time);
    },

    add(dateStr, time) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr || ""))
        return { ok: false, erro: "Data inválida." };
      const m = /^(\d{2}):(\d{2})$/.exec(time || "");
      if (!m || Number(m[1]) > 23 || Number(m[2]) > 59)
        return { ok: false, erro: "Horário inválido." };

      const hoje = todayDateStr();
      if (dateStr > hoje)
        return {
          ok: false,
          erro: "Não é possível inserir batida em data futura.",
        };
      if (dateStr === hoje && hmToMin(time) > Hora.nowMin())
        return { ok: false, erro: "Esse horário ainda não chegou." };

      const all = this._loadAll();
      const list = all[dateStr] || [];
      if (list.some((x) => x.time === time))
        return { ok: false, erro: "Essa batida manual já existe." };

      list.push({ time, createdAt: new Date().toISOString() });
      list.sort((a, b) => hmToMin(a.time) - hmToMin(b.time));
      all[dateStr] = list;
      this._saveAll(all);
      return { ok: true };
    },

    remove(dateStr, time) {
      const all = this._loadAll();
      if (!all[dateStr]) return false;
      const antes = all[dateStr].length;
      all[dateStr] = all[dateStr].filter((x) => x.time !== time);
      if (!all[dateStr].length) delete all[dateStr];
      this._saveAll(all);
      return true;
    },

    listAll() {
      const all = this._loadAll();
      const out = [];
      Object.keys(all).forEach((date) =>
        all[date].forEach((x) => out.push({ date, time: x.time })),
      );
      return out.sort(
        (a, b) => b.date.localeCompare(a.date) || b.time.localeCompare(a.time),
      );
    },

    prune(days = 400) {
      const cutoff = new Date();
      cutoff.setDate(cutoff.getDate() - days);
      const lim = this.dateStr(cutoff);
      const all = this._loadAll();
      let dirty = false;
      Object.keys(all).forEach((k) => {
        if (k < lim) {
          delete all[k];
          dirty = true;
        }
      });
      if (dirty) this._saveAll(all);
    },

    // Mescla batidas do espelho + manuais (ordenadas). Se o espelho já
    // tiver o mesmo horário, a manual é ignorada (sem duplicar).
    merge(dateStr, domBatidas) {
      const domMin = domBatidas.map((t) => Hora.toMin(t));
      const manuais = this.timesFor(dateStr).filter(
        (t) => !domMin.includes(hmToMin(t)),
      );
      if (!manuais.length) return { batidas: domBatidas, manuais: [] };
      const batidas = [...domBatidas, ...manuais].sort(
        (a, b) => Hora.toMin(a) - Hora.toMin(b),
      );
      return { batidas, manuais };
    },
  };

  /* =========================================================
       PunchMemory — batidas guardadas no clique de "Registrar ponto"
       (GM storage: compartilhado entre a página de batida e o espelho,
       que têm origens diferentes). Entram nos cálculos até o espelho
       mostrar a batida; aí são descartadas.
       Key: "ahg_punch_memory" { "YYYY-MM-DD": [{ time, ts }] }
    ========================================================= */

  const PunchMemory = {
    KEY: "ahg_punch_memory",

    _load() {
      const o = SharedStore.get(this.KEY, null);
      return o && typeof o === "object" ? o : {};
    },

    _save(o) {
      SharedStore.set(this.KEY, o);
    },

    // Chamado no clique de "Registrar ponto"
    registrar(agora = new Date()) {
      if (!CONFIG.MEMORIA_BATIDA?.ATIVO) return null;
      const dia = todayDateStr();
      const time = `${String(agora.getHours()).padStart(2, "0")}:${String(agora.getMinutes()).padStart(2, "0")}`;
      const o = this._load();
      // guarda só hoje (limpa dias anteriores)
      Object.keys(o).forEach((k) => k !== dia && delete o[k]);
      const lista = o[dia] || [];
      const tol = CONFIG.MEMORIA_BATIDA.TOLERANCIA_MIN;
      // clique duplo / confirmação repetida: ignora se já há uma tão próxima
      if (lista.some((x) => Math.abs(hmToMin(x.time) - hmToMin(time)) <= tol)) return time;
      // Posição da batida no dia: quantas já existiam (espelho + temporárias).
      // Quando o calendário tiver mais que isso, a batida dele substitui esta.
      const st = SharedStore.get("ahg_shared_state", null);
      const doEspelho = st && st.date === dia && Array.isArray(st.batidas) ? st.batidas.length : 0;
      const ordem = Math.max(doEspelho, 0) + lista.length;
      lista.push({ time, ts: agora.getTime(), ordem });
      o[dia] = lista.sort((a, b) => hmToMin(a.time) - hmToMin(b.time));
      this._save(o);
      return time;
    },

    pendentesHoje() {
      return (this._load()[todayDateStr()] || []).map((x) => ({ ...x }));
    },

    // Junta as batidas conhecidas com as guardadas que o espelho ainda não mostra.
    // reconciliar=true (espelho com o DOM de hoje): descarta as que já apareceram
    // e as velhas demais que nunca apareceram.
    merge(dateStr, batidas, reconciliar = false) {
      if (!CONFIG.MEMORIA_BATIDA?.ATIVO || dateStr !== todayDateStr())
        return { batidas, pendentes: [] };
      const o = this._load();
      const lista = o[dateStr] || [];
      if (!lista.length) return { batidas, pendentes: [] };

      const tol = CONFIG.MEMORIA_BATIDA.TOLERANCIA_MIN;
      const conhecidas = batidas.map((t) => Hora.toMin(t));
      // O horário válido é o do calendário: a temporária sai quando o calendário
      // mostra a mesma batida (±tol min) OU já tem a batida daquela posição.
      const apareceu = (x) =>
        conhecidas.some((m) => Math.abs(m - hmToMin(x.time)) <= tol) ||
        (Number.isInteger(x.ordem) && batidas.length > x.ordem);
      const expirada = (x) =>
        Date.now() - x.ts > (CONFIG.MEMORIA_BATIDA.EXPIRA_MIN || 120) * 60000;

      const pendentes = lista.filter((x) => !apareceu(x) && !(reconciliar && expirada(x)));

      if (reconciliar && pendentes.length !== lista.length) {
        lista
          .filter((x) => !apareceu(x) && expirada(x))
          .forEach((x) =>
            notif(
              `memoria-expirou-${dateStr}-${x.time}`,
              "⚠️ Batida não apareceu no espelho",
              `A batida das ${x.time} foi enviada mas não aparece no espelho há mais de ${CONFIG.MEMORIA_BATIDA.EXPIRA_MIN} min. Confira se o registro foi concluído.`,
              true,
              0,
            ),
          );
        if (pendentes.length) o[dateStr] = pendentes;
        else delete o[dateStr];
        this._save(o);
      }

      if (!pendentes.length) return { batidas, pendentes: [] };
      const todas = [...batidas, ...pendentes.map((x) => x.time)].sort(
        (a, b) => Hora.toMin(a) - Hora.toMin(b),
      );
      return { batidas: todas, pendentes: pendentes.map((x) => x.time) };
    },
  };

  /* =========================================================
       WorkdayStore — persistent workday state (localStorage)
    =========================================================
       Key: "ahg_workday_<YYYY-MM-DD>"
       Schema v1:
       {
           schemaVersion: 1,
           date: "YYYY-MM-DD",
           entries: [
               { type, time, source, createdAt }
           ],
           status: "OPEN" | "COMPLETED"
       }
       Event types (ACTUAL):
           WORK_START, BREAK_START, BREAK_END, WORK_END
       Source:
           DOM   — read from calendar DOM (.batida elements)
           MANUAL — explicitly registered by user
    ========================================================= */

  /* =========================================================
   Ticker — relógio em Web Worker (sem throttling em aba oculta)
========================================================= */
  const Ticker = {
    _handlers: [],
    _worker: null,
    _fallbackId: null,
    _started: false,

    on(everyMs, fn) {
      this._handlers.push({ everyMs, fn, last: 0 });
    },

    _loop() {
      const now = Date.now();
      Ticker._handlers.forEach((h) => {
        if (now - h.last >= h.everyMs) {
          h.last = now;
          try {
            h.fn(now);
          } catch (e) {
            console.error("[AHGORA PANEL] ticker:", e);
          }
        }
      });
    },

    _useFallback() {
      if (this._fallbackId) return;
      if (this._worker) {
        try {
          this._worker.terminate();
        } catch {
          /* silent */
        }
        this._worker = null;
      }
      console.warn("[AHGORA PANEL] Worker indisponível, usando setInterval");
      this._fallbackId = setInterval(() => this._loop(), 1000);
    },

    start() {
      if (this._started) return;
      this._started = true;

      try {
        const blob = new Blob(["setInterval(()=>postMessage(1),1000);"], {
          type: "application/javascript",
        });
        this._worker = new Worker(URL.createObjectURL(blob));
        this._worker.onmessage = () => this._loop();
        this._worker.onerror = () => this._useFallback(); // CSP bloqueando blob:
      } catch {
        this._useFallback();
      }

      // Web Lock: o Chrome não congela abas que seguram um lock ativo
      try {
        navigator.locks?.request("ahg-keepalive", () => new Promise(() => {}));
      } catch {
        /* silent */
      }
    },
  };

  const WorkdayStore = {
    _keyFor(dateStr) {
      return `ahg_workday_${dateStr}`;
    },

    // Delegação para o helper central
    _todayStr() {
      return todayDateStr();
    },

    load(dateStr) {
      try {
        const raw = localStorage.getItem(this._keyFor(dateStr));
        if (!raw) return null;
        const obj = JSON.parse(raw);
        if (!obj || obj.schemaVersion !== CONFIG.SCHEMA_VERSION) return null;
        return obj;
      } catch {
        return null;
      }
    },

    save(workday) {
      try {
        localStorage.setItem(
          this._keyFor(workday.date),
          JSON.stringify(workday),
        );
      } catch (e) {
        console.warn("[WorkdayStore] save failed:", e);
      }
    },

    loadToday() {
      const dateStr = this._todayStr();
      return (
        this.load(dateStr) || {
          schemaVersion: CONFIG.SCHEMA_VERSION,
          date: dateStr,
          entries: [],
          status: "OPEN",
        }
      );
    },

    syncFromDom(batidas) {
      const wd = this.loadToday();
      const TYPES = ["WORK_START", "BREAK_START", "BREAK_END", "WORK_END"];
      let dirty = false;

      const idxOf = (type) => {
        const i = TYPES.indexOf(type);
        if (i >= 0) return i;
        const m = /^PUNCH_(\d+)$/.exec(type);
        return m ? Number(m[1]) - 1 : -1;
      };

      // Remove entradas DOM que não existem mais (ex.: batida manual apagada)
      const antes = wd.entries.length;
      wd.entries = wd.entries.filter((e) => {
        if (e.source !== "DOM") return true;
        const idx = idxOf(e.type);
        return idx === -1 ? true : !!batidas[idx];
      });
      if (wd.entries.length !== antes) dirty = true;

      batidas.forEach((time, idx) => {
        if (!time) return;
        const type = TYPES[idx] || `PUNCH_${idx + 1}`;
        const existing = wd.entries.find((e) => e.type === type);

        if (!existing) {
          wd.entries.push({
            type,
            time,
            source: "DOM",
            createdAt: new Date().toISOString(),
          });
          dirty = true;
        } else if (existing.source === "DOM" && existing.time !== time) {
          existing.time = time;
          existing.createdAt = new Date().toISOString();
          dirty = true;
        }
        // MANUAL entries are never overwritten by DOM sync
      });

      if (wd.entries.length >= 4 && wd.status === "OPEN") {
        wd.status = "COMPLETED";
        dirty = true;
      } else if (
        wd.status === "COMPLETED" &&
        wd.entries.length < 4 &&
        !wd.entries.some((e) => e.type === "WORK_END")
      ) {
        wd.status = "OPEN"; // reabre o dia se a última batida foi removida
        dirty = true;
      }

      if (dirty) this.save(wd);
      return wd;
    },

    registerManual(type, time) {
      const wd = this.loadToday();
      const existing = wd.entries.find((e) => e.type === type);
      if (existing) {
        existing.time = time;
        existing.source = "MANUAL";
        existing.createdAt = new Date().toISOString();
      } else {
        wd.entries.push({
          type,
          time,
          source: "MANUAL",
          createdAt: new Date().toISOString(),
        });
      }
      if (type === "WORK_END") wd.status = "COMPLETED";
      this.save(wd);
      return wd;
    },

    pruneOld(days = 35) {
      try {
        const cutoff = new Date();
        cutoff.setDate(cutoff.getDate() - days);
        Object.keys(localStorage)
          .filter((k) => k.startsWith("ahg_workday_"))
          .forEach((k) => {
            const dateStr = k.replace("ahg_workday_", "");
            if (new Date(dateStr) < cutoff) localStorage.removeItem(k);
          });
      } catch {
        /* silent */
      }
    },
  };

  /* =========================================================
       EventEngine — actual events vs predictions
    =========================================================
       Consumes a WorkdayStore record + DOM batidas and produces:
       {
           actual:   { WORK_START, BREAK_START, BREAK_END, WORK_END }
           predicted: { WORK_END, BREAK_RETURN_MIN, BREAK_RETURN_MAX }
           effectiveBatidas: string[]   ← used by Jornada.*
           status: "OPEN" | "COMPLETED"
           frozen: boolean              ← true when WORK_END is an actual event
       }

       Rule: actual events take precedence over predictions.
             Once frozen=true, Jornada.calcularTrabalhado uses the
             actual WORK_END instead of Hora.nowMin().
    ========================================================= */

  const EventEngine = {
    TYPE_ORDER: ["WORK_START", "BREAK_START", "BREAK_END", "WORK_END"],

    // Build effective batidas array using actual entries when available,
    // falling back to DOM-sourced batidas otherwise.
    // Returns { effectiveBatidas, actual, frozen }
    resolve(workday, domBatidas) {
      // Index entries by type in one pass
      const actual = (workday.entries || []).reduce((acc, e) => {
        acc[e.type] = e;
        return acc;
      }, {});

      // Prefer MANUAL/actual entries; fall back to DOM
      const effectiveBatidas = this.TYPE_ORDER.map(
        (type, idx) => actual[type]?.time ?? domBatidas[idx] ?? null,
      ).filter(Boolean);

      // Append extra punches beyond the 4 known types
      domBatidas.slice(this.TYPE_ORDER.length).forEach((t) => {
        if (t) effectiveBatidas.push(t);
      });

      // Uma batida depois da saída (5ª, 7ª…) reabre o dia
      const frozen =
        !!actual["WORK_END"] && effectiveBatidas.length % 2 === 0;
      return { effectiveBatidas, actual, frozen };
    },

    status(workday) {
      return workday.status || "OPEN";
    },
  };

  /* =========================================================
       RuleEngine — configurable business-rule validation
    =========================================================
       Each rule returns:
       {
           rule: string,
           status: "OK" | "WARNING" | "VIOLATION" | "INFO",
           severity: "INFO" | "WARNING" | "ERROR",
           details: {}
       }
    ========================================================= */

  const RuleEngine = {
    evaluate(batidas, trabalhado) {
      return [
        this.dailyLimitRule(trabalhado),
        this.shiftLimitRule(batidas),
        this.breakRule(batidas),
        this.interjourneyRestRule(batidas),
      ].filter(Boolean);
    },

    dailyLimitRule(trabalhado) {
      const max = CONFIG.MAX_HORAS_DIA;
      if (trabalhado > max) {
        return {
          rule: "DAILY_LIMIT",
          status: "VIOLATION",
          severity: "ERROR",
          details: {
            maxMinutes: max,
            actualMinutes: trabalhado,
            excessMinutes: trabalhado - max,
          },
        };
      }
      if (trabalhado > CONFIG.CARGA_DIARIA) {
        return {
          rule: "DAILY_LIMIT",
          status: "WARNING",
          severity: "WARNING",
          details: {
            maxMinutes: max,
            actualMinutes: trabalhado,
            overtimeMinutes: trabalhado - CONFIG.CARGA_DIARIA,
          },
        };
      }
      return {
        rule: "DAILY_LIMIT",
        status: "OK",
        severity: "INFO",
        details: { actualMinutes: trabalhado },
      };
    },

    shiftLimitRule(batidas) {
      if (batidas.length < 1) return null;
      let maxShift = 0;
      for (let i = 0; i < batidas.length; i += 2) {
        const start = hmToMin(batidas[i]);
        const end = batidas[i + 1] ? hmToMin(batidas[i + 1]) : Hora.nowMin();
        maxShift = Math.max(maxShift, end - start);
      }
      const max = CONFIG.MAX_HORAS_TURNO;
      if (maxShift > max) {
        return {
          rule: "SHIFT_LIMIT",
          status: "VIOLATION",
          severity: "ERROR",
          details: { maxMinutes: max, actualMinutes: maxShift },
        };
      }
      return {
        rule: "SHIFT_LIMIT",
        status: "OK",
        severity: "INFO",
        details: { actualMinutes: maxShift },
      };
    },

    breakRule(batidas) {
      if (batidas.length < 3) return null;
      const breakMin = hmToMin(batidas[2]) - hmToMin(batidas[1]);
      const min = CONFIG.INTERVALO_MINIMO;
      const max = CONFIG.INTERVALO_MAXIMO;
      if (breakMin < min) {
        return {
          rule: "BREAK",
          status: "VIOLATION",
          severity: "ERROR",
          details: { requiredMinutes: min, actualMinutes: breakMin },
        };
      }
      if (breakMin > max) {
        return {
          rule: "BREAK",
          status: "WARNING",
          severity: "WARNING",
          details: { maxMinutes: max, actualMinutes: breakMin },
        };
      }
      return {
        rule: "BREAK",
        status: "OK",
        severity: "INFO",
        details: { actualMinutes: breakMin },
      };
    },

    interjourneyRestRule(batidas) {
      if (batidas.length < 1) return null;
      const d = new Date();
      d.setDate(d.getDate() - 1);
      const yesterday = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

      const ydWd = WorkdayStore.load(yesterday);
      if (!ydWd) return null;

      const ydEnd = ydWd.entries.find((e) => e.type === "WORK_END");
      if (!ydEnd) return null;

      const restMins = 24 * 60 - hmToMin(ydEnd.time) + hmToMin(batidas[0]);
      const required = CONFIG.DESCANSO_MINIMO;

      if (restMins < required) {
        return {
          rule: "INTERJOURNEY_REST",
          status: "VIOLATION",
          severity: "WARNING",
          details: { requiredMinutes: required, actualMinutes: restMins },
        };
      }
      return {
        rule: "INTERJOURNEY_REST",
        status: "OK",
        severity: "INFO",
        details: { actualMinutes: restMins },
      };
    },
  };

  /* =========================================================
       NotifScheduler — persistent notification schedule/recovery
    =========================================================
       Key: "ahg_notif_schedule"
       Schema:
       {
           schedules: [
               { id, type, scheduledFor (ISO), workdayDate, calcVersion, fired }
           ]
       }

       On page/iframe load:
       1. Load schedules
       2. Remove outdated (different workdayDate or already obsoleted by actual event)
       3. For scheduled events still in the future: set up setTimeout
       4. For scheduled events in the past (missed): fire immediately if < 60 min ago

       Deduplication: each id is unique; a new calcVersion obsoletes older schedules
       for the same type+workdayDate.
    ========================================================= */

  const NotifScheduler = {
    _KEY: "ahg_notif_schedule",
    _calcVersion: 0,
    _timers: new Map(),

    load() {
      const shared = SharedStore.get(this._KEY, null);
      if (shared && Array.isArray(shared.schedules)) return shared;
      // migração: lê do localStorage legado (origem do espelho)
      try {
        const raw = localStorage.getItem(this._KEY);
        if (raw) {
          const o = JSON.parse(raw);
          if (o && Array.isArray(o.schedules)) return o;
        }
      } catch {
        /* silent */
      }
      return { schedules: [] };
    },

    save(data) {
      if (!SharedStore.set(this._KEY, data)) {
        try {
          localStorage.setItem(this._KEY, JSON.stringify(data));
        } catch {
          /* silent */
        }
      }
    },

    // Schedule a future notification.
    // scheduledFor: ISO string  e.g. "2026-10-02T18:00:00"
    schedule(id, type, scheduledFor, workdayDate) {
      const data = this.load();
      this._calcVersion++;

      // Remove older schedules of same type+workdayDate
      data.schedules = data.schedules.filter(
        (s) => !(s.type === type && s.workdayDate === workdayDate),
      );

      data.schedules.push({
        id,
        type,
        scheduledFor,
        workdayDate,
        calcVersion: this._calcVersion,
        fired: false,
      });
      this.save(data);
      this._arm(id, type, scheduledFor, workdayDate);
    },

    // Cancel all schedules for a given type+workdayDate (e.g. after actual exit)
    cancel(type, workdayDate) {
      const data = this.load();
      const removed = data.schedules.filter(
        (s) => s.type === type && s.workdayDate === workdayDate,
      );
      removed.forEach((s) => {
        const t = this._timers.get(s.id);
        if (t) {
          clearTimeout(t);
          this._timers.delete(s.id);
        }
      });
      data.schedules = data.schedules.filter(
        (s) => !(s.type === type && s.workdayDate === workdayDate),
      );
      this.save(data);
    },

    // Recover and replay on page load
    recover(workdayDate) {
      const data = this.load();
      const now = Date.now();
      const MISSED_WINDOW_MS = CONFIG.NOTIF_RECOVERY_WINDOW_MS;

      data.schedules
        .filter((s) => s.workdayDate === workdayDate && !s.fired)
        .forEach((s) => {
          const t = new Date(s.scheduledFor).getTime();
          const diff = t - now;

          if (diff > 0) {
            // Ainda no futuro — armar timer
            this._arm(s.id, s.type, s.scheduledFor, s.workdayDate);
          } else if (diff > -MISSED_WINDOW_MS) {
            // Perdida mas recente — disparar agora com contexto de "atrasado"
            this._fireMissed(s.id, s.type, new Date(s.scheduledFor));
          }
          // Mais antiga que a janela: descartar silenciosamente
        });
    },

    // Chamado a cada 1s pelo Ticker: dispara o que venceu, sem depender de setTimeout
    tick() {
      const data = this.load();
      const now = Date.now();
      const today = todayDateStr();

      data.schedules
        .filter((s) => !s.fired && s.workdayDate === today)
        .forEach((s) => {
          const diff = new Date(s.scheduledFor).getTime() - now;
          if (diff > 0) return; // ainda no futuro
          if (diff > -2 * 60 * 1000)
            this._fire(s.id, s.type); // no horário (até 2 min de atraso)
          else if (diff > -CONFIG.NOTIF_RECOVERY_WINDOW_MS)
            this._fireMissed(s.id, s.type, new Date(s.scheduledFor)); // perdida recente
          else this._expire(s.id); // velha demais
        });
    },

    _expire(id) {
      const data = this.load();
      const s = data.schedules.find((x) => x.id === id);
      if (s && !s.fired) {
        s.fired = true;
        this.save(data);
      }
    },

    // Motor reserva (espelho fechado / sessão expirada): monta a jornada com as
    // últimas batidas publicadas pelo espelho + as guardadas no "Registrar ponto",
    // e agenda lembretes E saídas previstas (6h/8h/10h/ideal).
    ensureStatic() {
      const today = todayDateStr();
      const st = SharedStore.get("ahg_shared_state", null);
      const known =
        st && st.date === today
          ? st
          : { entries: [], frozen: false, batidas: [], saldoCompensar: 0 };
      const { batidas } = PunchMemory.merge(today, known.batidas || []);
      const TYPES = ["WORK_START", "BREAK_START", "BREAK_END", "WORK_END"];
      const entries = batidas.length
        ? batidas.slice(0, 4).map((time, i) => ({ type: TYPES[i], time }))
        : known.entries || [];
      const frozen = batidas.length
        ? batidas.length >= 4 && batidas.length % 2 === 0
        : !!known.frozen;
      const saldoCompensar =
        typeof known.saldoCompensar === "number" ? known.saldoCompensar : 0;
      const saidas = batidas.length
        ? Jornada.calcularSaidas(batidas, saldoCompensar)
        : { h6: null, h8: null, h10: null, saidaIdeal: null };
      this.updateFromContext(
        { jornadaHoje: { saidas }, frozen, workday: { entries } },
        today,
      );
    },

    _arm(id, type, scheduledFor, workdayDate) {
      const ms = new Date(scheduledFor).getTime() - Date.now();
      if (ms <= 0) return;

      const existing = this._timers.get(id);
      if (existing) clearTimeout(existing);

      const timer = setTimeout(() => {
        this._fire(id, type);
      }, ms);

      this._timers.set(id, timer);
    },

    _fire(id, type) {
      const data = this.load();
      const sched = data.schedules.find((s) => s.id === id);
      if (!sched || sched.fired) return;

      sched.fired = true;
      this.save(data);

      const LABELS = {
        EXPECTED_EXIT_H8: {
          title: "✅ Meta diária",
          body: "Você completou as 8h.",
        },
        EXPECTED_EXIT_H6: {
          title: "⚠️ Limite de turno",
          body: "Você atingiu 6h de turno.",
        },
        EXPECTED_EXIT_H10: {
          title: "⛔ Limite diário",
          body: "Atenção: 10h atingidas.",
        },
        EXPECTED_EXIT_IDEAL: {
          title: "🏆 Saída ideal",
          body: "Saldo semanal compensado.",
        },
        ENTRY_REMINDER: {
          title: "⏰ Hora de bater ponto!",
          body: "Lembre de registrar sua entrada.",
        },
      };
      let lbl = LABELS[type] || { title: `⏰ ${type}`, body: "" };
      let urgente = type.includes("H10") || type === "ENTRY_REMINDER";
      let opts = {};

      if (type === "LUNCH_REMINDER") {
        const antecip = Number(
          (/^LUNCH_REMINDER-(\d+)-/.exec(id) || [])[1] || 0,
        );
        const janela = LunchLive.corpo();
        lbl =
          antecip > 0
            ? {
                title: "🍽️ Almoço chegando",
                body: `Faltam ${antecip} minuto${antecip > 1 ? "s" : ""} para o horário de almoço (${CONFIG.NOTIFICACOES.HORARIO_ALMOCO}).\n${janela}`,
              }
            : {
                title: "🍽️ Hora do almoço!",
                body: `Não esqueça de bater o ponto de saída para o almoço.\n${janela}`,
              };
        urgente = antecip === 0; // só o aviso na hora exige confirmação
        opts = { tag: LunchLive.TAG }; // as atualizações vão substituir esta notificação
        LunchLive.start(); // começa a atualizar a janela de retorno
      }

      if (type === "LUNCH_RETURN_REMINDER") {
        const m = Number(CONFIG.NOTIFICACOES.RETORNO_ALMOCO_APOS_MIN) || 60;
        const txt = m % 60 === 0 ? `${m / 60}h` : `${m} min`;
        lbl = {
          title: "🍽️ Volta do almoço",
          body: `Já se passaram ${txt} da saída para o almoço. Registre o retorno.`,
        };
        urgente = true; // fica na tela até você fechar
      }

      notif(`sched-${id}`, lbl.title, lbl.body, urgente, 0, opts);
      this._timers.delete(id);
    },

    // Disparada quando uma notificação foi perdida (página estava fechada).
    // Inclui o horário original programado na mensagem para dar contexto.
    _fireMissed(id, type, scheduledDate) {
      const data = this.load();
      const sched = data.schedules.find((s) => s.id === id);
      if (!sched || sched.fired) return;

      sched.fired = true;
      // Agrupa: todos os avisos vencidos do mesmo tipo/dia viram UMA notificação
      const agora = Date.now();
      data.schedules.forEach((s) => {
        if (
          s.type === type &&
          s.workdayDate === sched.workdayDate &&
          !s.fired &&
          new Date(s.scheduledFor).getTime() <= agora
        )
          s.fired = true;
      });
      this.save(data);

      // Lembretes com antecedência mostram o horário-base, não o do aviso
      const horaBase = {
        ENTRY_REMINDER: CONFIG.NOTIFICACOES.HORARIO_ENTRADA_PADRAO,
        LUNCH_REMINDER: CONFIG.NOTIFICACOES.HORARIO_ALMOCO,
      }[type];
      const hora = horaBase
        ? horaBase
        : scheduledDate
          ? `${String(scheduledDate.getHours()).padStart(2, "0")}:${String(scheduledDate.getMinutes()).padStart(2, "0")}`
          : "";

      const LABELS_MISSED = {
        EXPECTED_EXIT_H8: {
          title: "⚠️ Você já deveria ter saído",
          body: `Meta de 8h era às ${hora}. Bata o ponto agora se ainda está trabalhando.`,
        },
        EXPECTED_EXIT_H6: {
          title: "⚠️ Turno excedeu 6h",
          body: `Limite de turno era às ${hora}.`,
        },
        EXPECTED_EXIT_H10: {
          title: "🚨 Limite diário ultrapassado",
          body: `10h foram atingidas às ${hora}. Bata o ponto de saída.`,
        },
        EXPECTED_EXIT_IDEAL: {
          title: "⏰ Saída ideal foi às " + hora,
          body: "Saldo semanal já foi compensado.",
        },
        ENTRY_REMINDER: {
          title: "⏰ Não esqueça de bater o ponto",
          body: `Seu horário de entrada era às ${hora}.`,
        },
        LUNCH_REMINDER: {
          title: "🍽️ Lembrete de almoço",
          body: `Horário de almoço: ${CONFIG.NOTIFICACOES.HORARIO_ALMOCO}. Registre a saída se ainda não bateu.\n${LunchLive.corpo()}`,
        },
        LUNCH_RETURN_REMINDER: {
          title: "🍽️ Retorno do almoço",
          body: `O retorno estava previsto para ${hora}. Registre o ponto de volta se já voltou.`,
        },
      };
      const lbl = LABELS_MISSED[type] || {
        title: `⏰ Perdida: ${type}`,
        body: `Programada para ${hora}.`,
      };
      this._timers.delete(id);
      this._enfileirarPerdida(type, lbl, sched.workdayDate);
    },

    // Junta as perdidas que chegam juntas (ex.: notebook acordando) num resumo só
    _perdidas: [],
    _perdidasTimer: null,
    _enfileirarPerdida(type, lbl, workdayDate) {
      this._perdidas.push({ type, lbl, workdayDate });
      clearTimeout(this._perdidasTimer);
      this._perdidasTimer = setTimeout(() => {
        const itens = this._perdidas.splice(0);
        if (!itens.length) return;
        if (itens.length === 1) {
          const { type: t, lbl: l, workdayDate: w } = itens[0];
          notif(`missed-${t}-${w}`, l.title, l.body, true, 0);
          return;
        }
        const corpo = itens.map((x) => `• ${x.lbl.title}`).join("\n");
        notif(
          `missed-resumo-${itens.map((x) => x.type).join("-")}-${itens[0].workdayDate}`,
          `📬 Enquanto você estava fora (${itens.length})`,
          corpo,
          true,
          0,
        );
      }, 1500);
    },

    // Called from checarNotifs to update the persistent schedule.
    // Single load + single save per render tick.
    updateFromContext(ctx, todayStr) {
      const { jornadaHoje } = ctx;
      const frozen = ctx.frozen || false;

      // ── Helpers ──────────────────────────────────────────────────────
      const now = new Date();
      const datePfx = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
      const minToIso = (min) => {
        const n = ((Math.round(min) % 1440) + 1440) % 1440;
        return `${datePfx}T${String(Math.floor(n / 60)).padStart(2, "0")}:${String(n % 60).padStart(2, "0")}:00`;
      };
      const isFuture = (iso) => new Date(iso).getTime() > Date.now();
      const horarioValido = (h) =>
        typeof h === "string" && /^([01]?\d|2[0-3]):[0-5]\d$/.test(h.trim());

      // upsert por ID: permite vários lembretes do mesmo tipo (ex.: 15 e 5 min antes)
      const upsert = (data, id, type, iso) => {
        data.schedules = data.schedules.filter((s) => s.id !== id);
        data.schedules.push({
          id,
          type,
          scheduledFor: iso,
          workdayDate: todayStr,
          calcVersion: this._calcVersion,
          fired: false,
        });
        // setTimeout só no espelho (iframe). Fora dele quem dispara é o tick(),
        // guardado pelo líder — evita timer órfão disparando em duplicidade.
        if (window.top !== window) this._arm(id, type, iso, todayStr);
      };

      // Cancela os pendentes (não disparados) de um tipo no dia
      const cancelPending = (data, type) => {
        const antes = data.schedules.length;
        data.schedules = data.schedules.filter(
          (s) => !(s.type === type && s.workdayDate === todayStr && !s.fired),
        );
        [...this._timers.keys()]
          .filter((id) => id.startsWith(type) && id.endsWith(todayStr))
          .forEach((id) => {
            clearTimeout(this._timers.get(id));
            this._timers.delete(id);
          });
        return data.schedules.length !== antes;
      };

      // ── Workday frozen: cancelar TODAS as notificações do dia ────────
      if (frozen) {
        const data = this.load();
        const EXIT_TYPES = [
          "EXPECTED_EXIT_H6",
          "EXPECTED_EXIT_H8",
          "EXPECTED_EXIT_H10",
          "EXPECTED_EXIT_IDEAL",
          "ENTRY_REMINDER",
          "LUNCH_REMINDER",
          "LUNCH_RETURN_REMINDER",
        ];
        let changed = false;
        EXIT_TYPES.forEach((type) => {
          const before = data.schedules.length;
          data.schedules = data.schedules.filter(
            (s) => !(s.type === type && s.workdayDate === todayStr),
          );
          if (data.schedules.length !== before) {
            [...this._timers.keys()]
              .filter((id) => id.startsWith(type))
              .forEach((id) => {
                clearTimeout(this._timers.get(id));
                this._timers.delete(id);
              });
            changed = true;
          }
        });
        if (changed) this.save(data);
        return;
      }

      // ── Batch único: load → modificar → save ────────────────────────
      const data = this.load();
      this._calcVersion++;
      let changed = false;

      // Limpeza: só a agenda de hoje interessa (evita crescer para sempre)
      const totalAntes = data.schedules.length;
      data.schedules = data.schedules.filter((s) => s.workdayDate === todayStr);
      if (data.schedules.length !== totalAntes) changed = true;

      const entries = ctx.workday?.entries || [];
      const temEntrada = entries.some((e) => e.type === "WORK_START");
      const temAlmoco = entries.some((e) => e.type === "BREAK_START");
      // Fim de semana, feriado (calendário do simulador) ou férias confirmadas:
      // sem lembretes de entrada/almoço
      const diaDeTrabalho = DiaTrabalho.ehDiaDeTrabalho(new Date());

      // Lembrete genérico: agenda `antecips` minutos antes de `horario`.
      // Se não estiver ativo (ou horário vazio/inválido), cancela os pendentes.
      const lembrete = (type, horario, antecips, ativo) => {
        if (!ativo || !horarioValido(horario)) {
          if (cancelPending(data, type)) changed = true;
          return;
        }
        const baseMin = hmToMin(horario.trim());
        (Array.isArray(antecips) ? antecips : []).forEach((antecipMin) => {
          const iso = minToIso(baseMin - antecipMin);
          if (!isFuture(iso)) return;
          upsert(data, `${type}-${antecipMin}-${todayStr}`, type, iso);
          changed = true;
        });
      };

      // 1. Entrada: só enquanto a entrada não foi batida
      lembrete(
        "ENTRY_REMINDER",
        CONFIG.NOTIFICACOES.HORARIO_ENTRADA_PADRAO,
        CONFIG.NOTIFICACOES.entrada,
        !temEntrada && diaDeTrabalho,
      );

      // 2. Almoço (opcional): só se HORARIO_ALMOCO estiver preenchido,
      //    a entrada já foi batida e a saída para o almoço ainda não
      lembrete(
        "LUNCH_REMINDER",
        CONFIG.NOTIFICACOES.HORARIO_ALMOCO,
        CONFIG.NOTIFICACOES.almoco,
        temEntrada && !temAlmoco && diaDeTrabalho,
      );

      // 3. Retorno do almoço (opcional): N min após a saída para o almoço REAL.
      //    Cancela se o retorno já foi batido ou se o parâmetro estiver desativado.
      const saidaAlmoco = entries.find((e) => e.type === "BREAK_START");
      const temRetorno = entries.some((e) => e.type === "BREAK_END");
      const aposMin = Number(CONFIG.NOTIFICACOES.RETORNO_ALMOCO_APOS_MIN);

      if (saidaAlmoco && !temRetorno && aposMin > 0) {
        const iso = minToIso(hmToMin(saidaAlmoco.time) + aposMin);
        if (isFuture(iso)) {
          upsert(
            data,
            `LUNCH_RETURN_REMINDER-${todayStr}`,
            "LUNCH_RETURN_REMINDER",
            iso,
          );
          changed = true;
        }
      } else if (cancelPending(data, "LUNCH_RETURN_REMINDER")) {
        changed = true;
      }

      // 4. Saídas previstas
      const saidas = jornadaHoje.saidas;
      [
        { type: "EXPECTED_EXIT_H6", min: saidas.h6 },
        { type: "EXPECTED_EXIT_H8", min: saidas.h8 },
        { type: "EXPECTED_EXIT_H10", min: saidas.h10 },
        { type: "EXPECTED_EXIT_IDEAL", min: saidas.saidaIdeal },
      ].forEach(({ type, min }) => {
        if (min === null || min === undefined) return;
        // Saldo semanal zerado: saída ideal = 8h → evita duas notificações iguais
        if (type === "EXPECTED_EXIT_IDEAL" && min === saidas.h8) {
          if (cancelPending(data, type)) changed = true;
          return;
        }
        const iso = minToIso(min);
        if (!isFuture(iso)) return;
        upsert(data, `${type}-${todayStr}`, type, iso);
        changed = true;
      });

      if (changed) this.save(data);
    },
  };

  /* =========================================================
   LunchLive — atualiza a notificação de almoço com a janela
   de retorno (mínimo/máximo) até a saída ser registrada.
   Usa CONFIG.INTERVALO_MINIMO / INTERVALO_MAXIMO.
   Key: "ahg_lunch_live"  { date, active, startedAt, lastAt }
========================================================= */

  const LunchLive = {
    _KEY: "ahg_lunch_live",
    TAG: "ahg-lunch-live", // mesma tag = a notificação é substituída

    _load() {
      try {
        const o = JSON.parse(localStorage.getItem(this._KEY) || "null");
        return o && o.date === todayDateStr() ? o : null;
      } catch {
        return null;
      }
    },

    _save(o) {
      try {
        if (o) localStorage.setItem(this._KEY, JSON.stringify(o));
        else localStorage.removeItem(this._KEY);
      } catch {
        /* silent */
      }
    },

    // Janela de retorno considerando que a saída seria AGORA
    corpo() {
      const base = Hora.nowMin();
      const min = base + CONFIG.INTERVALO_MINIMO;
      const max = base + CONFIG.INTERVALO_MAXIMO;
      return `Se sair agora:\n⏳ Retorno mínimo: ${Hora.fmtHour(min)}\n⚠️ Retorno máximo: ${Hora.fmtHour(max)}`;
    },

    // Chamado quando o lembrete de almoço dispara
    start() {
      if (!(Number(CONFIG.NOTIFICACOES.ALMOCO_ATUALIZAR_MIN) > 0)) return;
      const cur = this._load();
      if (cur && cur.active) return;
      this._save({
        date: todayDateStr(),
        active: true,
        startedAt: Date.now(),
        lastAt: Date.now(),
      });
    },

    stop() {
      this._save(null);
    },

    // Chamado a cada 1s pelo Ticker (roda também em aba oculta)
    tick() {
      const st = this._load();
      if (!st || !st.active) return;

      const wd = WorkdayStore.loadToday();
      const jaSaiu = wd.entries.some((e) => e.type === "BREAK_START");
      const encerrado =
        wd.status === "COMPLETED" ||
        wd.entries.some((e) => e.type === "WORK_END");
      const maxMs =
        (Number(CONFIG.NOTIFICACOES.ALMOCO_ATUALIZAR_MAX_MIN) || 120) * 60000;
      const expirou = Date.now() - st.startedAt > maxMs;

      if (jaSaiu || encerrado || expirou) {
        this.stop();
        return;
      }

      // Enquanto ativo, recarrega o espelho com mais frequência para enxergar a batida
      const refMin = Number(CONFIG.NOTIFICACOES.ALMOCO_REFRESH_MIN);
      if (refMin > 0) {
        const alvo = Date.now() + refMin * 60000;
        if (STATE.nextRefresh > alvo) STATE.nextRefresh = alvo;
      }

      const everyMs = Number(CONFIG.NOTIFICACOES.ALMOCO_ATUALIZAR_MIN) * 60000;
      if (Date.now() - st.lastAt < everyMs) return;

      st.lastAt = Date.now();
      this._save(st);

      notif(
        `lunchlive-${st.lastAt}`,
        "🍽️ Saída para o almoço",
        this.corpo(),
        true,
        0,
        {
          tag: this.TAG,
          silent: true, // atualizações sem som
          timeout: everyMs + 15000, // some sozinha logo após a batida
          // fechou a notificação → para. O guard de 3s ignora o "fechamento"
          // da notificação antiga quando ela é substituída pela nova.
          onDone: (user) => {
            if (user && Date.now() - st.lastAt > 3000) LunchLive.stop();
          },
        },
      );
    },
  };

  /* =========================================================
       Hora — formatação e conversão de tempo
    ========================================================= */

  const Hora = {
    toMin(s) {
      if (!s) return null;
      s = String(s).trim();
      const neg = s.startsWith("-");
      const clean = s.replace(/[^0-9:]/g, "");
      const [h, m] = clean.split(":").map(Number);
      if (isNaN(h)) return null;
      return neg ? -(h * 60 + (m || 0)) : h * 60 + (m || 0);
    },

    fmtMin(m) {
      if (m === null || m === undefined) return "--:--";
      const neg = m < 0;
      const abs = Math.abs(Math.round(m));
      return `${neg ? "-" : ""}${String(Math.floor(abs / 60)).padStart(2, "0")}:${String(abs % 60).padStart(2, "0")}`;
    },

    fmtHour(m) {
      if (m === null || m === undefined) return "--:--";
      const n = ((Math.round(m) % 1440) + 1440) % 1440;
      return `${String(Math.floor(n / 60)).padStart(2, "0")}:${String(n % 60).padStart(2, "0")}`;
    },

    fmtCountdown(ms) {
      const totalSec = Math.max(0, Math.floor(ms / 1000));
      const min = Math.floor(totalSec / 60);
      const sec = totalSec % 60;
      return `${min}m ${String(sec).padStart(2, "0")}s`;
    },

    nowMin() {
      const d = new Date();
      return d.getHours() * 60 + d.getMinutes();
    },
  };

  /* =========================================================
       DataHelper — semana, feriados, dias úteis, período
    ========================================================= */

  const DataHelper = {
    DIAS_SEMANA: [
      "Domingo",
      "Segunda",
      "Terça",
      "Quarta",
      "Quinta",
      "Sexta",
      "Sábado",
    ],
    DIAS_SEMANA_CURTO: ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"],
    MESES: [
      "Janeiro",
      "Fevereiro",
      "Março",
      "Abril",
      "Maio",
      "Junho",
      "Julho",
      "Agosto",
      "Setembro",
      "Outubro",
      "Novembro",
      "Dezembro",
    ],

    getWeekNumber(date) {
      const d = new Date(
        Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()),
      );
      d.setUTCDate(d.getUTCDate() + 4 - (d.getUTCDay() || 7));
      const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
      return Math.ceil(((d - yearStart) / 86400000 + 1) / 7);
    },

    sameWeek(a, b) {
      const startOfWeek = (d) => {
        const date = new Date(d);
        const day = date.getDay();
        const diff = date.getDate() - day + (day === 0 ? -6 : 1);
        return new Date(date.setDate(diff));
      };
      const wa = startOfWeek(a);
      const wb = startOfWeek(b);
      return (
        wa.getFullYear() === wb.getFullYear() &&
        wa.getMonth() === wb.getMonth() &&
        wa.getDate() === wb.getDate()
      );
    },

    isWeekend(date) {
      const d = date.getDay();
      return d === 0 || d === 6;
    },

    getPeriodo() {
      const hoje = new Date();
      const ano = hoje.getFullYear();
      const mes = hoje.getMonth();
      const mesStr = String(mes + 1).padStart(2, "0");
      return {
        ano,
        mes,
        descricao: `${this.MESES[mes]} ${ano}`,
        arquivo: `Ahgora_${ano}-${mesStr}`,
        inicio: new Date(ano, mes, 1),
        fim: new Date(ano, mes + 1, 0),
      };
    },

    // Constrói objeto período a partir de ano/mês explícitos (0-based)
    getPeriodoObj(ano, mes) {
      const mesStr = String(mes + 1).padStart(2, "0");
      return {
        ano,
        mes,
        descricao: `${this.MESES[mes]} ${ano}`,
        arquivo: `Ahgora_${ano}-${mesStr}`,
        inicio: new Date(ano, mes, 1),
        fim: new Date(ano, mes + 1, 0),
      };
    },

    // Lê o mês/ano visível no cabeçalho do calendário da Ahgora
    getPeriodoVisivel() {
      // Seletor preciso: botão "Abril/2026" na toolbar do espelho.
      // Exclui .v-menu.escala (menu de escala no painel lateral) e
      // .v-menu__content (dropdown aberto) usando :not().
      // O botão correto fica em: .layout.espelho > .card > .layout.row > .v-menu.v-menu--inline
      const elBotao = document.querySelector(
        ".layout.espelho > .card .v-menu.v-menu--inline:not(.escala) .v-menu__activator .v-btn__content",
      );
      if (elBotao) {
        // firstChild = nó de texto "Abril/2026", ignora o <i>keyboard_arrow_down</i>
        const texto =
          elBotao.firstChild?.nodeType === Node.TEXT_NODE
            ? elBotao.firstChild.textContent.trim()
            : elBotao.textContent.replace(/keyboard_arrow_down/gi, "").trim();
        const resultado = this._parsePeriodoTexto(texto);
        if (resultado) return resultado;
      }

      // Fallback: painel lateral .espelho-resumo-dia contém "ABRIL 2026" como texto puro
      const elResumo = document.querySelector(
        ".espelho-resumo-dia .layout.ma-2.align-center.justify-center.column",
      );
      if (elResumo) {
        const resultado = this._parsePeriodoTexto(elResumo.textContent.trim());
        if (resultado) return resultado;
      }

      // Último fallback: mês atual
      const hoje = new Date();
      return { ano: hoje.getFullYear(), mes: hoje.getMonth() };
    },

    // Nomes de meses normalizados (sem acentos, minúsculos) — gerado uma vez
    _MESES_NORM: null,

    _getMesesNorm() {
      if (!this._MESES_NORM) {
        this._MESES_NORM = this.MESES.map((m) =>
          m
            .toLowerCase()
            .normalize("NFD")
            .replace(/[\u0300-\u036f]/g, ""),
        );
      }
      return this._MESES_NORM;
    },

    // Extrai { ano, mes } de textos como "Junho/2026" ou "junho de 2026"
    _parsePeriodoTexto(texto) {
      if (!texto) return null;
      const anoMatch = texto.match(/\d{4}/);
      if (!anoMatch) return null;
      const ano = parseInt(anoMatch[0], 10);
      const lower = texto
        .toLowerCase()
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "");
      const nomes = this._getMesesNorm();
      for (let i = 0; i < nomes.length; i++) {
        if (lower.includes(nomes[i].slice(0, 3))) return { ano, mes: i };
      }
      return null;
    },

    fmtData(date) {
      return date.toLocaleDateString("pt-BR");
    },
  };

  /* =========================================================
       Jornada — regras de negócio, sem HTML
    ========================================================= */

  const Jornada = {
    calcularTurno(entrada, saida, trabalhadoTotal) {
      const e = Hora.toMin(entrada);
      const s = saida ? Hora.toMin(saida) : Hora.nowMin();
      const total = s - e;
      const aberto = !saida;
      const excedeTurno = total >= CONFIG.MAX_HORAS_TURNO;
      const proximoTurno = total >= CONFIG.MAX_HORAS_TURNO - CONFIG.AVISO_TURNO;
      const excedeDia = trabalhadoTotal >= CONFIG.MAX_HORAS_DIA;
      const proximoDia =
        trabalhadoTotal >= CONFIG.MAX_HORAS_DIA - CONFIG.AVISO_DIA;
      const classe =
        excedeTurno || excedeDia
          ? "danger"
          : proximoTurno || proximoDia
            ? "warn"
            : "infos";
      return { entrada, saida: saida || null, aberto, total, classe };
    },

    // ateAgora=true: turno aberto é contado até o horário atual (só faz sentido hoje).
    // Em dias passados o turno sem saída é ignorado (dia incompleto), para o saldo
    // não variar conforme a hora em que o relatório é aberto.
    calcularTrabalhado(batidas, ateAgora = true) {
      let total = 0;
      for (let i = 0; i < batidas.length; i += 2) {
        const e = Hora.toMin(batidas[i]);
        if (!batidas[i + 1] && !ateAgora) continue;
        const s = batidas[i + 1] ? Hora.toMin(batidas[i + 1]) : Hora.nowMin();
        total += s - e;
      }
      return total;
    },

    // saldoCompensar: saldo do mês (até ontem) ou do banco de horas, já sem a
    // faixa de tolerância. Positivo antecipa a saída ideal; negativo atrasa.
    calcularSaidas(batidas, saldoCompensar) {
      let h6 = null,
        h8 = null,
        h10 = null;

      // Limite de 6h vale para o turno em andamento; no intervalo (2 batidas) não há turno aberto
      if (batidas.length >= 3) {
        h6 = Hora.toMin(batidas[2]) + CONFIG.MAX_HORAS_TURNO;
      } else if (batidas.length === 1) {
        h6 = Hora.toMin(batidas[0]) + CONFIG.MAX_HORAS_TURNO;
      }

      if (batidas.length >= 2) {
        // Duas ou mais batidas: pode calcular h8/h10 a partir do 2º turno
        const e1 = Hora.toMin(batidas[0]);
        const s1 = Hora.toMin(batidas[1]);
        const t1 = s1 - e1;
        const e2 = batidas[2] ? Hora.toMin(batidas[2]) : Hora.nowMin();
        h8 = e2 + (CONFIG.CARGA_DIARIA - t1);
        h10 = e2 + (CONFIG.MAX_HORAS_DIA - t1);
      }
      // Com apenas 1 batida o turno máximo é 6h, por isso h8/h10 não se aplicam:
      // o usuário precisa primeiro registrar o intervalo antes de poder completar 8h.

      // Saída ideal compensa o saldo (mês ou banco), mas nunca passa do limite
      // legal de 10h nem fica antes do início do turno em andamento
      let saidaIdeal = h8 !== null ? h8 - (Number(saldoCompensar) || 0) : null;
      const compensacaoParcial = saidaIdeal !== null && h10 !== null && saidaIdeal > h10;
      if (compensacaoParcial) saidaIdeal = h10;
      if (saidaIdeal !== null && batidas.length >= 2) {
        const inicioTurno = batidas[2] ? Hora.toMin(batidas[2]) : Hora.nowMin();
        if (saidaIdeal < inicioTurno) saidaIdeal = inicioTurno;
      }
      return { h6, h8, h10, saidaIdeal, compensacaoParcial };
    },

    calcularIntervalo(batidas) {
      if (batidas.length !== 2)
        return { retornoMinimo: null, retornoMaximo: null };
      const s1 = Hora.toMin(batidas[1]);
      return {
        retornoMinimo: s1 + CONFIG.INTERVALO_MINIMO,
        retornoMaximo: s1 + CONFIG.INTERVALO_MAXIMO,
      };
    },

    calcularDescanso(batidas) {
      // Interjornada conta a partir da última saída (quantidade par de batidas)
      if (batidas.length < 4 || batidas.length % 2 !== 0) return null;
      return Hora.toMin(batidas[batidas.length - 1]) + CONFIG.DESCANSO_MINIMO;
    },

    resolverEstado(batidas) {
      const qtd = batidas.length;
      if (qtd === 0) return { codigo: "SEM_BATIDA", label: "🛬 Não iniciado" };
      if (qtd === 1) return { codigo: "TURNO_1", label: "🥇 Primeiro turno" };
      if (qtd === 2) return { codigo: "INTERVALO", label: "⏸ Intervalo" };
      if (qtd === 3) return { codigo: "TURNO_2", label: "🥈 Segundo turno" };
      // 5ª, 7ª… batida: voltou a trabalhar depois de encerrar
      if (qtd % 2 === 1) return { codigo: "TURNO_EXTRA", label: "➕ Turno extra" };
      return { codigo: "ENCERRADO", label: "🛫 Encerrado" };
    },

    resolverAlerta(batidas, trabalhado) {
      if (trabalhado > CONFIG.MAX_HORAS_DIA) return "⚠️ Limite diário excedido";
      if (batidas.length >= 2) {
        const t1 = Hora.toMin(batidas[1]) - Hora.toMin(batidas[0]);
        if (t1 > CONFIG.MAX_HORAS_TURNO) return "⚠️ Primeiro turno excedeu 6h";
      }
      return null;
    },

    calcularDia(diaData, saldoCompensar) {
      const { batidas, trabalhado, isBusinessDay } = diaData;
      const estado = this.resolverEstado(batidas);
      const alerta = this.resolverAlerta(batidas, trabalhado);
      const saidas = this.calcularSaidas(batidas, saldoCompensar);
      const intervalo = this.calcularIntervalo(batidas);
      const retorno11h = this.calcularDescanso(batidas);

      const turno1 =
        batidas.length >= 1
          ? this.calcularTurno(batidas[0], batidas[1] || null, trabalhado)
          : null;
      const turno2 =
        batidas.length >= 3
          ? this.calcularTurno(batidas[2], batidas[3] || null, trabalhado)
          : null;

      return { estado, alerta, saidas, intervalo, retorno11h, turno1, turno2 };
    },
  };

  /* =========================================================
       DOM — extração de dados do calendário
    ========================================================= */

  const DOM = {
    extrairDias(periodo) {
      // periodo = { ano, mes } — mês 0-based
      const ano = periodo ? periodo.ano : new Date().getFullYear();
      const mes = periodo ? periodo.mes : new Date().getMonth();
      const resultado = [];

      const hoje = new Date();
      const hojeAno = hoje.getFullYear();
      const hojeMes = hoje.getMonth();
      const hojeDia = hoje.getDate();

      document.querySelectorAll(".v-calendar-weekly__day").forEach((day) => {
        if (day.classList.contains("v-outside")) return;

        const label = day.querySelector(".v-calendar-weekly__day-label");
        if (!label) return;

        const numeroDia = Number(label.textContent.trim());
        if (!numeroDia) return;

        const isPresentClass = day.classList.contains("v-present");
        const isFuture = day.classList.contains("v-future");
        const isHoliday = [...day.querySelectorAll(".material-icons")].some(
          (x) => x.textContent.trim() === "star",
        );

        const data = new Date(ano, mes, numeroDia);
        const weekDay = data.getDay();

        const isToday =
          isPresentClass ||
          (ano === hojeAno && mes === hojeMes && numeroDia === hojeDia);

        // Batidas do espelho + batidas manuais locais (mescladas e ordenadas)
        const domBatidas = [...day.querySelectorAll(".batida")]
          .filter((x) => !x.classList.contains("prevista"))
          .map((x) => x.textContent.trim());
        const mesclado = ManualPunches.merge(
          ManualPunches.dateStr(data),
          domBatidas,
        );
        const { manuais } = mesclado;
        // Hoje: soma as batidas enviadas que o espelho ainda não mostra
        const mem = isToday
          ? PunchMemory.merge(ManualPunches.dateStr(data), mesclado.batidas, true)
          : { batidas: mesclado.batidas, pendentes: [] };
        const batidas = mem.batidas;
        const pendentes = mem.pendentes;

        const possuiBatidas = batidas.length > 0;
        // Dia útil de verdade (tem carga de 8h) x dia que apenas entra nos totais
        const isDiaUtil = weekDay !== 0 && weekDay !== 6 && !isHoliday;
        const isBusinessDay = isDiaUtil || possuiBatidas;
        const trabalhado = possuiBatidas
          ? Jornada.calcularTrabalhado(batidas, isToday)
          : 0;
        const incompleto = !isToday && batidas.length % 2 === 1;
        // Fim de semana/feriado trabalhado: tudo é saldo positivo (sem carga diária)
        const saldo = !isBusinessDay
          ? 0
          : isDiaUtil
            ? trabalhado - CONFIG.CARGA_DIARIA
            : trabalhado;

        resultado.push({
          elemento: day,
          data,
          isToday,
          isFuture,
          isHoliday,
          isBusinessDay,
          isDiaUtil,
          incompleto,
          isWeekend: DataHelper.isWeekend(data),
          semana: DataHelper.getWeekNumber(data),
          diaSemana: DataHelper.DIAS_SEMANA[data.getDay()],
          batidas,
          domBatidas,
          manuais,
          pendentes,
          trabalhado,
          saldo,
        });
      });

      return resultado;
    },

    getCompanyCode() {
      const local = localStorage
        .getItem("@batidaOnline/companyCodeDefault")
        ?.trim();
      if (local) return local;
      try {
        return GM_getValue("ahg_company_code", null) || null;
      } catch {
        return null;
      }
    },

    getBatidaUrl() {
      const code = this.getCompanyCode();
      if (!code) return null;
      return `${CONFIG.BATIDA_URL}?defaultDevice=${encodeURIComponent(code)}`;
    },
  };

  /* =========================================================
       BancoHoras — leitura do saldo do banco (topo da página) e
       cálculo de folgas respeitando a tolerância diária.

       Regra da tolerância (±CONFIG.TOLERANCIA, padrão 10 min):
       - diferença do dia dentro da tolerância é zerada → não credita
         nem abate nada;
       - fora dela conta o valor INTEIRO.
       Logo, o banco só pode ser abatido quando passa da tolerância
       (ex.: banco 6 min → fazer +11 min hoje → banco 17 min →
       amanhã sair 17 min antes abate os 17).
    ========================================================= */

  const BancoHoras = {
    KEY: "ahg_banco_horas",

    ativo() {
      return !!CONFIG.BANCO_HORAS?.ATIVO;
    },

    // "+12:30", "-03:15", "−1:05", "12h30", "Saldo: -0:45" → minutos
    parse(txt) {
      const m = /([+\-−])?\s*(\d{1,4})\s*[:h]\s*(\d{2})/.exec(String(txt || ""));
      if (!m) return null;
      const v = Number(m[2]) * 60 + Number(m[3]);
      return m[1] === "-" || m[1] === "−" ? -v : v;
    },

    // Roda em todos os frames: quem enxergar o saldo publica no storage compartilhado
    capturar() {
      if (!this.ativo()) return;
      const sel = CONFIG.BANCO_HORAS.SELETOR;
      if (!sel) return; // leitura ainda não configurada
      try {
        const el = document.querySelector(sel);
        if (!el) return;
        const min = this.parse(el.textContent);
        if (min === null) return;
        const cur = SharedStore.get(this.KEY, null);
        if (!cur || cur.min !== min || Date.now() - cur.ts > 10 * 60000)
          SharedStore.set(this.KEY, { min, ts: Date.now(), data: todayDateStr() });
      } catch {
        /* silent */
      }
    },

    // Saldo conhecido (até ontem) ou null se desativado / não lido / velho
    saldo() {
      if (!this.ativo()) return null;
      const o = SharedStore.get(this.KEY, null);
      if (!o || typeof o.min !== "number") return null;
      if (Date.now() - o.ts > (CONFIG.BANCO_HORAS.VALIDADE_H || 72) * 3600000) return null;
      return o;
    },

    tol() {
      return CONFIG.TOLERANCIA;
    },

    utilizavel(B) {
      return B > this.tol();
    },

    // Opções para hoje. h8 = horário (min) em que completa a carga diária.
    // agora = minutos do relógio (para não sugerir sair no passado).
    hoje(B, h8, agora) {
      if (h8 === null || h8 === undefined) return null;
      const tol = this.tol();
      const r = { semAbater: h8 - tol, usar: null, acumular: null, compensar: null };
      if (B < 0) {
        // Banco negativo: a meta é zerar a dívida. O crédito do dia só conta se
        // passar da tolerância, então dívida de até 10 min exige +11 (sobra crédito).
        const extra = Math.max(tol + 1, -B);
        r.compensar = { extra, sair: h8 + extra, bancoDepois: B + extra };
      } else if (this.utilizavel(B)) {
        // sair mais cedo usando o banco: abate tudo o que for > tolerância
        const sair = Math.max(h8 - B, agora);
        const abate = h8 - sair;
        r.usar =
          abate > tol
            ? { sair, abate, resta: B - abate }
            : null; // já passou do horário em que dava para abater
      } else {
        // 0 ≤ banco ≤ tolerância: ainda não dá para abater. Um dia com crédito
        // acima da tolerância (+11) leva o banco acima de 10 min.
        const extra = tol + 1;
        r.acumular = { extra, sair: h8 + extra, bancoDepois: B + extra };
      }
      return r;
    },

    // Quantas folgas de dia inteiro / meio período o banco cobre
    folgas(B) {
      const carga = CONFIG.CARGA_DIARIA;
      const meio = Math.round(carga / 2);
      const ok = this.utilizavel(B);
      const resto = ((B % carga) + carga) % carga;
      return {
        diasInteiros: ok ? Math.max(0, Math.floor(B / carga)) : 0,
        faltaProximoDia: B >= 0 ? carga - resto : carga - B,
        meiosPeriodos: ok ? Math.max(0, Math.floor(B / meio)) : 0,
        meio,
      };
    },

    // Dias úteis que, tirados de folga, emendam com feriados/fins de semana.
    // Retorna os melhores (maior bloco de folga) nos próximos N dias.
    emendas(hojeData, dias = CONFIG.BANCO_HORAS.EMENDAS_DIAS || 120, max = 5) {
      const st = FeriasStore.load();
      const cal = FeriasCalendario.criar(st.cal);
      const ferias = DiaTrabalho.periodos(st).filter((p) => p.confirmado);
      const emFerias = (d) =>
        ferias.some((p) => FData.diff(p.ini, d) >= 0 && FData.diff(d, p.fim) >= 0);
      const folga = (d) => cal.info(d).folga || emFerias(d);
      const res = [];
      for (let i = 1; i <= dias; i++) {
        const d = FData.add(hojeData, i);
        if (folga(d)) continue;
        // só vale a pena se encostar em folga dos dois lados ou formar 4+ dias
        let antes = 0;
        while (antes < 15 && folga(FData.add(d, -(antes + 1)))) antes++;
        let depois = 0;
        while (depois < 15 && folga(FData.add(d, depois + 1))) depois++;
        const bloco = antes + 1 + depois;
        // fim de semana comum (sexta ou segunda) dá 3 dias: só interessa com feriado
        const temFeriado = [...Array(bloco).keys()].some((j) => {
          const x = FData.add(d, j - antes);
          return !!cal.info(x).feriado;
        });
        if (bloco < 4 || !temFeriado) continue;
        res.push({ data: d, bloco, de: FData.add(d, -antes), ate: FData.add(d, depois) });
      }
      return res.sort((a, b) => b.bloco - a.bloco || a.data - b.data).slice(0, max)
        .sort((a, b) => a.data - b.data);
    },
  };

  /* =========================================================
       Relatorio — organiza dados, sem HTML nem Blob
    ========================================================= */

  const Relatorio = {
    gerarMensal(dias, periodo) {
      const hoje = new Date();
      const p =
        periodo ||
        DataHelper.getPeriodoObj(hoje.getFullYear(), hoje.getMonth());

      const diasFuturos = dias.filter((x) => x.isFuture && x.isBusinessDay);

      const diasDoPeriodo = dias.filter(
        (x) => x.data.getFullYear() === p.ano && x.data.getMonth() === p.mes,
      );

      const registros = this.gerarRegistros(diasDoPeriodo);
      const semanas = this.montarSemanas(registros);
      const resumo = this.montarResumo(registros, diasFuturos.length, p);

      const diaHoje = dias.find((x) => x.isToday) || null;
      return {
        registros,
        semanas,
        resumo,
        periodo: p,
        diaHoje,
      };
    },

    gerarRegistros(dias) {
      let saldoMesAcum = 0;
      let saldoSemAcum = 0;
      let semanaAnterior = null;

      return dias
        .filter((x) => !x.isFuture)
        .sort((a, b) => a.data - b.data)
        .map((d) => {
          const semana = d.semana;
          if (semana !== semanaAnterior) {
            saldoSemAcum = 0;
            semanaAnterior = semana;
          }

          const b = d.batidas;
          const turno1Min =
            b[0] && b[1] ? Hora.toMin(b[1]) - Hora.toMin(b[0]) : null;
          const turno2Min =
            b[2] && b[3] ? Hora.toMin(b[3]) - Hora.toMin(b[2]) : null;
          const intervMin =
            b[1] && b[2] ? Hora.toMin(b[2]) - Hora.toMin(b[1]) : null;

          // Tolerância: saldo dentro do intervalo [-TOLERANCIA, +TOLERANCIA] é zerado
          const saldoBruto = d.isBusinessDay ? d.saldo : 0;
          const emTolerancia =
            d.isBusinessDay &&
            d.batidas.length > 0 &&
            Math.abs(saldoBruto) <= CONFIG.TOLERANCIA;
          const saldoEfetivo = emTolerancia ? 0 : saldoBruto;

          if (d.isBusinessDay) {
            saldoMesAcum += saldoEfetivo;
            saldoSemAcum += saldoEfetivo;
          }

          return {
            data: d.data,
            diaSemana: d.diaSemana,
            semana,
            isBusinessDay: d.isBusinessDay,
            isHoliday: d.isHoliday,
            isWeekend: d.isWeekend,
            isToday: d.isToday,
            estado: Jornada.resolverEstado(b).codigo,
            batidas: [...b],
            turno1: turno1Min,
            turno2: turno2Min,
            intervalo: intervMin,
            trabalhado: d.trabalhado,
            saldoDia: saldoBruto, // saldo real sem tolerância (para exibição)
            saldoEfetivo, // saldo com tolerância aplicada (para totais)
            emTolerancia, // flag para highlight no modal
            saldoSemana: saldoSemAcum,
            saldoMes: saldoMesAcum,
          };
        });
    },

    montarSemanas(registros) {
      const mapa = new Map();
      registros.forEach((r) => {
        if (!mapa.has(r.semana)) mapa.set(r.semana, []);
        mapa.get(r.semana).push(r);
      });
      return [...mapa.entries()].map(([semana, itens]) => ({
        semana,
        itens,
        totalTrabalhado: itens.reduce((a, b) => a + b.trabalhado, 0),
        // totais usam saldoEfetivo — tolerância já aplicada
        totalSaldo: itens
          .filter((x) => x.isBusinessDay)
          .reduce((a, b) => a + b.saldoEfetivo, 0),
      }));
    },

    montarResumo(registros, diasFuturos, periodo) {
      const comBatidas = registros.filter((x) => x.batidas.length > 0);
      const uteis = registros.filter((x) => x.isBusinessDay);
      const fds = registros.filter((x) => x.isWeekend && x.batidas.length > 0);
      const totalMes = uteis.reduce((a, b) => a + b.trabalhado, 0);
      const saldoMes = uteis.reduce((a, b) => a + b.saldoEfetivo, 0);
      // Sem o dia em andamento: não "amanhece" com -8h
      const saldoMesAteOntem = uteis
        .filter((x) => !x.isToday)
        .reduce((a, b) => a + b.saldoEfetivo, 0);
      const media = comBatidas.length > 0 ? totalMes / comBatidas.length : 0;
      const trabalhos = comBatidas.map((x) => x.trabalhado);
      const maior = trabalhos.length ? Math.max(...trabalhos) : 0;
      const menor = trabalhos.length ? Math.min(...trabalhos) : 0;
      const p = periodo || DataHelper.getPeriodo();

      return {
        periodo: p,
        totalMes,
        saldoMes,
        saldoMesAteOntem,
        diasRegistrados: comBatidas.length,
        diasUteis: uteis.length,
        diasFds: fds.length,
        diasFuturos,
        media,
        maior,
        menor,
      };
    },

    gerarLinhasCSV(registros) {
      return registros.map((r) => {
        const b = r.batidas;
        return [
          DataHelper.fmtData(r.data),
          r.diaSemana,
          r.semana,
          r.isBusinessDay ? "Sim" : "Não",
          r.isHoliday ? "Sim" : "Não",
          r.estado,
          b[0] || "",
          b[1] || "",
          b[2] || "",
          b[3] || "",
          r.turno1 !== null ? Hora.fmtMin(r.turno1) : "",
          r.turno2 !== null ? Hora.fmtMin(r.turno2) : "",
          r.intervalo !== null ? Hora.fmtMin(r.intervalo) : "",
          r.batidas.length > 0 ? Hora.fmtMin(r.trabalhado) : "",
          r.isBusinessDay ? Hora.fmtMin(r.saldoDia) : "",
          Hora.fmtMin(r.saldoSemana),
          Hora.fmtMin(r.saldoMes),
        ];
      });
    },
  };

  /* =========================================================
       Exportador — apenas exporta, não calcula
    ========================================================= */

  const Exportador = {
    download(conteudo, nomeArquivo, tipo) {
      const bom = tipo.includes("csv") ? "\uFEFF" : "";
      const blob = new Blob([bom + conteudo], { type: tipo });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = nomeArquivo;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      setTimeout(() => URL.revokeObjectURL(url), 5000);
    },

    csv(relatorio) {
      const { resumo, periodo } = relatorio;
      const sep = ";";

      const cabecalhoResumo = [
        ["Período", periodo.descricao],
        ["Gerado em", new Date().toLocaleString("pt-BR")],
        ["Carga diária", Hora.fmtMin(CONFIG.CARGA_DIARIA)],
        ["Máx. turno", Hora.fmtMin(CONFIG.MAX_HORAS_TURNO)],
        ["Máx. dia", Hora.fmtMin(CONFIG.MAX_HORAS_DIA)],
        ["Horas realizadas", Hora.fmtMin(resumo.totalMes)],
        ["Saldo mensal", Hora.fmtMin(resumo.saldoMes)],
        ["Dias registrados", resumo.diasRegistrados],
        ["Dias úteis", resumo.diasUteis],
        ["Média diária", Hora.fmtMin(resumo.media)],
        ["Maior jornada", Hora.fmtMin(resumo.maior)],
        ["Menor jornada", Hora.fmtMin(resumo.menor)],
      ].map(([k, v]) => `"${k}"${sep}"${v}"`);

      const cabecalhoDados = [
        "Data",
        "Dia",
        "Semana",
        "Útil",
        "Feriado",
        "Estado",
        "Batida 1",
        "Batida 2",
        "Batida 3",
        "Batida 4",
        "1º Turno",
        "2º Turno",
        "Intervalo",
        "Trabalhado",
        "Saldo dia",
        "Saldo semana",
        "Saldo mês",
      ]
        .map((v) => `"${v}"`)
        .join(sep);

      const linhas = Relatorio.gerarLinhasCSV(relatorio.registros).map((cols) =>
        cols.map((v) => `"${v}"`).join(sep),
      );

      const conteudo = [...cabecalhoResumo, "", cabecalhoDados, ...linhas].join(
        "\r\n",
      );

      this.download(
        conteudo,
        `${periodo.arquivo}.csv`,
        "text/csv;charset=utf-8;",
      );
    },
  };

  /* =========================================================
       Template — apenas HTML reutilizável, sem lógica
    ========================================================= */

  const Template = {
    linha(lbl, val, classe = "infos", extra = "") {
      return `<div class="a-row ${classe} ${extra}"><span class="a-lbl">${lbl}</span><span class="a-val">${val}</span></div>`;
    },

    label(txt) {
      return `<span class="a-lbl">${txt}</span>`;
    },

    valor(txt, cor = "neu") {
      return `<span class="a-val ${cor}">${txt}</span>`;
    },

    secao(txt) {
      return `<div class="a-sec">${txt}</div>`;
    },

    divisor() {
      return `<hr class="a-div">`;
    },

    badge(txt, cor) {
      return `<span class="a-badge a-badge--${cor}">${txt}</span>`;
    },

    botao(id, lbl, icone = "") {
      return `<div class="a-row infos clickable" id="${id}">${this.label(`${icone} ${lbl}`)}</div>`;
    },

    turno(numero, turno) {
      if (!turno) return "";
      // Horários vêm do DOM do espelho: escapados antes de ir para o innerHTML
      const saidaLabel = turno.aberto ? "<em>Agora</em>" : escHtml(turno.saida);
      const statusLabel = turno.aberto ? "· em andamento" : "";
      return `
            <div class="a-row ${turno.classe}">
                <span class="a-lbl">
                    ${numero}º turno
                    <small style="display:block;margin-top:2px;">${escHtml(turno.entrada)} → ${saidaLabel} ${statusLabel}</small>
                </span>
                <span class="a-val neu">${Hora.fmtMin(turno.total)}</span>
            </div>`;
    },

    titulo(icone, txt) {
      return `<div class="a-tit">${icone} ${txt}<span class="a-x" id="ahg-min">–</span></div>`;
    },

    rodape(atualizado, nextRefresh, versao) {
      return `<div class="a-foot">Atualizado ${atualizado} · Reload em ${Hora.fmtCountdown(nextRefresh - Date.now())} · v${versao}</div>`;
    },

    menu(id, lbl, icone, aberto, conteudo) {
      const seta = aberto ? "▼" : "▶";
      return `
            <div class="a-menu">
                <div class="a-row infos clickable a-menu-toggle" id="${id}-toggle">
                    ${this.label(`${seta} ${icone} ${lbl}`)}
                </div>
                <div class="a-menu-body" id="${id}-body" style="display:${aberto ? "flex" : "none"};flex-direction:column;gap:4px;padding-top:4px;">
                    ${conteudo}
                </div>
            </div>`;
    },
  };

  /* =========================================================
       UI — apenas renderização, sem cálculos
    ========================================================= */

  const UI = {
    render(ctx) {
      const p = document.getElementById("ahg-panel");
      if (!p) return;
      p.innerHTML = this.buildPanel(ctx);
      this.registrarEventos(ctx);
    },

    buildPanel(ctx) {
      const { resumo, relatorio, periodo } = ctx;

      const hoje = new Date();
      const ehMesAtual =
        periodo.ano === hoje.getFullYear() && periodo.mes === hoje.getMonth();

      const secaoOperacional = ehMesAtual
        ? `
                    ${this.renderStatus(ctx)}
                    ${Template.divisor()}
                    ${this.renderAlertasCLT(ctx)}
                    ${this.renderPendentes(ctx)}
                    ${this.renderHoje(ctx)}
                    ${Template.divisor()}
                    ${this.renderSaidas(ctx)}
                    ${this.renderIntervalo(ctx)}
                    ${Template.divisor()}
                    ${this.renderBanco(ctx)}
            `
        : `
                    <div class="a-row infos" style="opacity:0.5;">
                        ${Template.label(`📅 Visualizando ${periodo.descricao}`)}
                    </div>
                    ${Template.divisor()}
            `;

      return `
                ${Template.titulo("⏱", "Painel Inteligente")}
                <div class="a-body">
                    ${secaoOperacional}
                    ${this.renderMensal(ctx)}
                    ${Template.divisor()}
                    ${this.renderFerias()}
                    ${Template.botao("ahg-open-manuais", "Batidas manuais", "✍️")}
                    ${Template.botao("ahg-open-config", "Configurações", "⚙️")}
                    ${Template.divisor()}
                    ${this.renderRelatorios(ctx)}
                    ${CONFIG.DEBUG_NOTIF ? `${Template.divisor()}${this.renderDebugNotif(ctx)}` : ""}
                </div>
                ${Template.rodape(Hora.fmtHour(Hora.nowMin()), STATE.nextRefresh, CONFIG.VERSAO)}
            `;
    },

    renderStatus(ctx) {
      const { jornadaHoje } = ctx;
      const codigo = jornadaHoje.estado.codigo;
      const temDetalhe = codigo !== "SEM_BATIDA"; // há batidas para detalhar
      const expandido = temDetalhe && STATE.statusExpandido;

      const alertaHtml = jornadaHoje.alerta
        ? Template.linha(
            "Alerta",
            `<span class="a-val neg">${jornadaHoje.alerta}</span>`,
            "danger",
          )
        : "";

      // Linha de situação: clicável sempre que houver batidas
      const seta = expandido ? "▾" : "▸";
      const situacaoHtml = temDetalhe
        ? `<div class="a-row infos clickable" id="ahg-status-toggle" style="user-select:none;">
                       <span class="a-lbl">Situação</span>
                       <span class="a-val neu" style="display:flex;align-items:center;gap:5px;">
                           ${jornadaHoje.estado.label}
                           <span style="font-size:16px;line-height:1;">${seta}</span>
                       </span>
                   </div>`
        : Template.linha(
            "Situação",
            `<span class="a-val neu">${jornadaHoje.estado.label}</span>`,
            "infos",
          );

      // Detalhe expandido: turnos, intervalo e o que está em andamento
      let detalheHtml = "";
      if (expandido) {
        const { turno1, turno2 } = jornadaHoje;
        const actualExit = jornadaHoje.saidas?.actualExit;

        const linhaTurno = (n, t, saidaFinal) => {
          if (!t) return "";
          const fim = t.aberto ? "agora" : (saidaFinal ?? t.saida ?? "--:--");
          return `<div class="a-status-detalhe-linha${t.aberto ? " a-status-detalhe-linha--aberto" : ""}">
                           <span>${n}º turno${t.aberto ? '<small class="a-status-tag">em andamento</small>' : ""}</span>
                           <span>${t.entrada} → ${fim}</span>
                           <span class="a-val neu" style="font-size:13px;">${Hora.fmtMin(t.total)}</span>
                       </div>`;
        };

        // Intervalo: concluído (entre os dois turnos) ou em andamento
        let linhaIntervalo = "";
        if (turno1?.saida && turno2?.entrada) {
          const intervMin =
            Hora.toMin(turno2.entrada) - Hora.toMin(turno1.saida);
          linhaIntervalo = `<div class="a-status-detalhe-linha a-status-detalhe-linha--intervalo">
                                    <span>Intervalo</span>
                                    <span>${turno1.saida} → ${turno2.entrada}</span>
                                    <span style="font-size:13px;color:#555880;">${Hora.fmtMin(intervMin)}</span>
                                </div>`;
        } else if (codigo === "INTERVALO" && turno1?.saida) {
          const decorrido = Hora.nowMin() - Hora.toMin(turno1.saida);
          linhaIntervalo = `<div class="a-status-detalhe-linha a-status-detalhe-linha--intervalo a-status-detalhe-linha--aberto">
                                    <span>Intervalo<small class="a-status-tag">em andamento</small></span>
                                    <span>${turno1.saida} → agora</span>
                                    <span class="a-val neu" style="font-size:13px;">${Hora.fmtMin(decorrido)}</span>
                                </div>`;
        }

        detalheHtml = `
                    <div class="a-status-detalhe" id="ahg-status-detalhe">
                        ${linhaTurno(1, turno1)}
                        ${linhaIntervalo}
                        ${linhaTurno(2, turno2, actualExit)}
                    </div>`;
      }

      return `
                ${Template.secao("Status atual")}
                ${situacaoHtml}
                ${detalheHtml}
                ${alertaHtml}
            `;
    },

    renderHoje(ctx) {
      // Os turnos ficam só no detalhe da "Situação" (status expansível)
      const { resumo } = ctx;
      const hoje = resumo.diaHoje;
      if (!hoje) return "";

      const corSaldo = hoje.trabalhado >= CONFIG.CARGA_DIARIA ? "pos" : "warn";
      const corSaldoDia = hoje.saldo >= 0 ? "pos" : "neg";

      return `
                ${Template.secao("Hoje")}
                ${Template.linha("Trabalhado", `<span class="a-val ${corSaldo}">${Hora.fmtMin(hoje.trabalhado)}</span>`, "infos")}
                ${Template.linha("Saldo do dia", `<span class="a-val ${corSaldoDia}">${Hora.fmtMin(hoje.saldo)}</span>`, "infos")}
            `;
    },

    renderSaidas(ctx) {
      const { jornadaHoje } = ctx;
      const s = jornadaHoje.saidas;

      // Cada linha só aparece quando o valor existe
      const linha6 =
        s.h6 !== null
          ? Template.linha(
              "⚠️ 6h (limite turno)",
              `<span class="a-val warn">${Hora.fmtHour(s.h6)}</span>`,
              "warn",
            )
          : "";
      const linha8 =
        s.h8 !== null
          ? Template.linha(
              "✅ 8h (meta diária)",
              `<span class="a-val pos">${Hora.fmtHour(s.h8)}</span>`,
              "ok",
            )
          : "";
      const linha10 =
        s.h10 !== null
          ? Template.linha(
              "⛔️ 10h (limite dia)",
              `<span class="a-val neg">${Hora.fmtHour(s.h10)}</span>`,
              "danger",
            )
          : "";
      const linhaIdeal =
        s.saidaIdeal !== null
          ? Template.linha(
              `🏆 Saída ideal <small>(compensa ${s.fonteIdeal === "banco" ? "o banco" : "o mês"}${s.compensacaoParcial ? "; parcial: limite 10h" : ""})</small>`,
              `<span class="a-val neu">${Hora.fmtHour(s.saidaIdeal)}</span>`,
              "infos",
            )
          : "";

      // Nada a mostrar (ex: workday encerrado)
      if (!linha6 && !linha8 && !linha10 && !linhaIdeal) return "";

      return `
                ${Template.secao("Saídas previstas")}
                ${linha6}
                ${linha8}
                ${linha10}
                ${linhaIdeal}
            `;
    },

    renderIntervalo(ctx) {
      const { jornadaHoje } = ctx;
      const { retornoMinimo, retornoMaximo } = jornadaHoje.intervalo;
      const retorno11h = jornadaHoje.retorno11h;

      if (!retornoMinimo && !retorno11h) return "";

      const blocoIntervalo = retornoMinimo
        ? `
                ${Template.divisor()}
                ${Template.secao("Intervalo")}
                ${Template.linha("⏳ Retorno mínimo", `<span class="a-val neu">${Hora.fmtHour(retornoMinimo)}</span>`, "infos")}
                ${Template.linha("⚠️ Retorno máximo", `<span class="a-val warn">${Hora.fmtHour(retornoMaximo)}</span>`, "warn")}
            `
        : "";

      const blocoDescanso = retorno11h
        ? `
                ${Template.linha("🛌 Retorne após (11h)", `<span class="a-val neu">${Hora.fmtHour(retorno11h)}</span>`, "infos")}
            `
        : "";

      return blocoIntervalo + blocoDescanso;
    },

    renderMensal(ctx) {
      const { resumo, periodo } = ctx;
      // Indica quando o calendário exibe mês diferente do atual
      const hoje = new Date();
      const ehMesAtual =
        periodo.ano === hoje.getFullYear() && periodo.mes === hoje.getMonth();
      // Banco de horas ativo e lido: substitui o saldo mensal (só no mês atual)
      const banco = ehMesAtual ? resumo.banco : null;
      const hojeEfetivo = resumo.diaHoje?.saldoEfetivo ?? 0;
      // No mês atual o saldo principal é "até ontem"; o projetado inclui o dia em andamento
      const principal = banco
        ? banco.min
        : ehMesAtual
          ? resumo.saldoMesAteOntem
          : resumo.saldoMes;
      const projetadoValor = banco ? banco.min + hojeEfetivo : resumo.saldoMes;
      const cor = principal >= 0 ? "ok" : "warn";
      const corVal = principal >= 0 ? "pos" : "neg";
      const labelPeriodo = banco
        ? "Banco de horas"
        : ehMesAtual
          ? "Mensal"
          : `Mensal — ${periodo.descricao}`;
      const projetado = ehMesAtual
        ? `<div class="a-row infos">
                    ${Template.label("📈 Projetado com hoje")}
                    <span class="a-val ${projetadoValor >= 0 ? "pos" : "neg"}">${Hora.fmtMin(projetadoValor)}</span>
                </div>`
        : "";
      const lida = banco ? new Date(banco.ts) : null;
      const rotulo = banco
        ? `🏦 Banco <small>(lido ${FData.fmtCurto(lida)} ${Hora.fmtHour(lida.getHours() * 60 + lida.getMinutes())})</small>`
        : ehMesAtual
          ? "Saldo até ontem"
          : "Saldo mensal";
      return `
                ${Template.secao(labelPeriodo)}
                <div class="a-row ${cor}">
                    ${Template.label(rotulo)}
                    <span class="a-val ${corVal}">
                        ${Hora.fmtMin(principal)}
                        <small>${resumo.diasFuturos} úteis restantes</small>
                    </span>
                </div>
                ${projetado}
                <div class="a-row infos">
                    ${Template.label("📊 Horas realizadas")}
                    <span class="a-val neu">${Hora.fmtMin(resumo.totalMes)}</span>
                </div>
            `;
    },

    // Próximas férias (do simulador): contagem regressiva e prazo para pedir ao RH
    renderFerias() {
      let p = null;
      try {
        p = DiaTrabalho.proximas();
      } catch {
        return "";
      }
      if (!p) return "";
      const hoje = FData.hoje();
      const ate = FData.diff(hoje, p.ini);
      let titulo;
      let detalhe;
      if (ate <= 0) {
        titulo = `🏖️ De férias até ${FData.fmtCurto(p.fim)}`;
        detalhe = `retorno ${FData.dow(FData.add(p.fim, 1))} ${FData.fmtCurto(FData.add(p.fim, 1))}`;
      } else {
        titulo = `🏖️ Férias em ${ate} dia${ate > 1 ? "s" : ""}`;
        const limite = FeriasRegras.dataSolicitacao(p.ini);
        const faltam = FData.diff(hoje, limite);
        detalhe = p.confirmado
          ? `${FData.fmtCurto(p.ini)} → ${FData.fmtCurto(p.fim)} · aprovada`
          : faltam >= 0
            ? `${FData.fmtCurto(p.ini)} (simulada) · 📨 pedir até ${FData.fmtCurto(limite)}`
            : `${FData.fmtCurto(p.ini)} (simulada) · prazo de pedido encerrado`;
      }
      const cls = !p.confirmado && ate > 0 && FData.diff(hoje, FeriasRegras.dataSolicitacao(p.ini)) <= 7 ? "warn" : "infos";
      return `
            <div class="a-row ${cls} clickable" id="ahg-ferias-linha">
                <span class="a-lbl">${titulo}<small style="display:block;margin-top:2px;">${detalhe}</small></span>
            </div>`;
    },

    // Batidas enviadas pelo "Registrar ponto" que o espelho ainda não mostra
    renderPendentes(ctx) {
      const pend = ctx.resumo?.diaHoje?.pendentes || [];
      if (!pend.length) return "";
      return `${pend
        .map((t) =>
          Template.linha(
            `⏳ Batida ${escHtml(t)} enviada <small>(aguardando o espelho; já está nos cálculos)</small>`,
            "",
            "warn",
          ),
        )
        .join("")}${Template.divisor()}`;
    },

    // Banco de horas: abater hoje, folgas inteiras/meio período e melhores emendas.
    // Só aparece com o banco ativo E o saldo lido do topo da página.
    renderBanco(ctx) {
      const info = BancoHoras.saldo();
      if (!info) return "";
      const B = info.min;
      const tol = BancoHoras.tol();
      const fmtB = (m) => `${m >= 0 ? "+" : "−"}${Hora.fmtMin(Math.abs(m))}`;
      // O saldo do banco aparece no bloco "Banco de horas" (antes "Mensal")
      const linhas = [];

      // Hoje
      const dia = ctx.resumo?.diaHoje;
      const h8 = ctx.jornadaHoje?.saidas?.h8;
      const diaUtil = dia ? (dia.isDiaUtil ?? dia.isBusinessDay) : false;
      if (diaUtil && !ctx.frozen) {
        const op = BancoHoras.hoje(B, h8, Hora.nowMin());
        if (!op) {
          linhas.push(Template.linha("⏳ Registre o intervalo para calcular a saída de hoje", "", "infos"));
        } else {
          linhas.push(
            Template.linha(`🟢 Sem abater (tolerância ${tol} min)`, `<span class="a-val neu">${Hora.fmtHour(op.semAbater)}</span>`, "infos"),
          );
          if (op.usar)
            linhas.push(
              Template.linha(
                `🏦 Usando o banco <small>(abate ${Hora.fmtMin(op.usar.abate)}, resta ${fmtB(op.usar.resta)})</small>`,
                `<span class="a-val pos">${Hora.fmtHour(op.usar.sair)}</span>`,
                "ok",
              ),
            );
          if (op.compensar)
            linhas.push(
              Template.linha(
                op.compensar.bancoDepois > 0
                  ? `⏫ Para zerar o banco faça +${op.compensar.extra} min hoje <small>(até ${tol} min fica na tolerância e não conta; banco vai a ${fmtB(op.compensar.bancoDepois)})</small>`
                  : `⏫ Para zerar o banco faça +${Hora.fmtMin(op.compensar.extra)} hoje`,
                `<span class="a-val warn">${Hora.fmtHour(op.compensar.sair)}</span>`,
                "warn",
              ),
            );
          if (op.acumular)
            linhas.push(
              Template.linha(
                `⏫ Banco ≤ ${tol} min não abate. Faça +${op.acumular.extra} min hoje <small>(banco vai a ${fmtB(op.acumular.bancoDepois)} e dá para abater amanhã)</small>`,
                `<span class="a-val warn">${Hora.fmtHour(op.acumular.sair)}</span>`,
                "warn",
              ),
            );
        }
      }

      // Folgas
      const f = BancoHoras.folgas(B);
      linhas.push(
        Template.linha(
          `📅 Folga de dia inteiro <small>(${f.diasInteiros ? `cobre ${f.diasInteiros}` : "ainda não cobre"} · faltam ${Hora.fmtMin(f.faltaProximoDia)} p/ a ${f.diasInteiros + 1}ª)</small>`,
          "",
          f.diasInteiros ? "ok" : "infos",
        ),
      );
      linhas.push(
        Template.linha(
          `🌓 Meio período (${Hora.fmtMin(f.meio)}) <small>(${f.meiosPeriodos ? `cobre ${f.meiosPeriodos}` : "ainda não cobre"})</small>`,
          "",
          f.meiosPeriodos ? "ok" : "infos",
        ),
      );

      // Melhores dias (emendas com feriados de SP)
      let emendasHtml = "";
      try {
        const emendas = BancoHoras.emendas(FData.hoje());
        emendasHtml = emendas
          .map((e, i) => {
            const precisa = (i + 1) * CONFIG.CARGA_DIARIA;
            const cobre = B >= precisa && B > tol;
            const st = cobre ? "✅ banco cobre" : `faltam ${Hora.fmtMin(precisa - Math.max(B, 0))}`;
            return Template.linha(
              `🌉 ${FData.dow(e.data)} ${FData.fmtCurto(e.data)} <small>(${e.bloco} dias: ${FData.fmtCurto(e.de)}–${FData.fmtCurto(e.ate)} · ${st})</small>`,
              "",
              cobre ? "ok" : "infos",
            );
          })
          .join("");
      } catch {
        /* calendário indisponível */
      }

      return `
                ${Template.secao("Folgas (banco de horas)")}
                ${linhas.join("")}
                ${emendasHtml ? `${Template.secao("Melhores dias p/ folga")}${emendasHtml}` : ""}
                ${Template.divisor()}`;
    },

    // Alertas de CLT calculados pelo RuleEngine (intervalo, interjornada, limites)
    renderAlertasCLT(ctx) {
      const res = ctx.ruleResults || [];
      const linhas = res
        .filter((r) => r.status === "VIOLATION" || (r.status === "WARNING" && r.rule === "BREAK"))
        .map((r) => {
          const d = r.details || {};
          const txt = {
            DAILY_LIMIT: `⛔ Jornada de ${Hora.fmtMin(d.actualMinutes)} passou de 10h`,
            SHIFT_LIMIT: `⚠️ Turno de ${Hora.fmtMin(d.actualMinutes)} passou de 6h`,
            BREAK:
              r.status === "VIOLATION"
                ? `⚠️ Intervalo de ${d.actualMinutes} min (mínimo ${d.requiredMinutes} min)`
                : `⚠️ Intervalo de ${Hora.fmtMin(d.actualMinutes)} (máximo ${Hora.fmtMin(d.maxMinutes)})`,
            INTERJOURNEY_REST: `🛌 Interjornada de ${Hora.fmtMin(d.actualMinutes)} (mínimo 11h)`,
          }[r.rule];
          return txt
            ? Template.linha(txt, "", r.severity === "ERROR" ? "danger" : "warn")
            : "";
        })
        .join("");
      return linhas ? `${Template.secao("Alertas CLT")}${linhas}${Template.divisor()}` : "";
    },

    renderRelatorios(ctx) {
      const { periodo } = ctx;
      const seta = STATE.menuRelatorios ? "▼" : "▶";
      const itens = `
                ${Template.botao("ahg-open-details-menu", "Detalhamento mensal", "📋")}
                ${Template.botao("ahg-export-csv", "Exportar CSV", "📥")}
                ${Template.botao("ahg-open-ferias", "Simulador de férias", "🏖️")}
            `;
      return `
            <div class="a-menu">
                <div class="a-row infos clickable a-menu-toggle" id="ahg-relatorios-toggle">
                    ${Template.label(`${seta} 📁 Relatórios`)}
                    <span class="a-val neu" style="font-size:11px;opacity:0.7;">${periodo.descricao}</span>
                </div>
                <div class="a-menu-body" id="ahg-relatorios-body" style="display:${STATE.menuRelatorios ? "flex" : "none"};flex-direction:column;gap:4px;padding-top:4px;">
                    ${itens}
                </div>
            </div>`;
    },

    renderDebugNotif(ctx) {
      const seta = STATE.menuDebug ? "▼" : "▶";
      return `
            <div class="a-menu">
                <div class="a-row warn clickable a-menu-toggle" id="ahg-debug-toggle" style="border-color:#886600;">
                    ${Template.label(`${seta} 🧪 Testes de notificação`)}
                </div>
                <div class="a-menu-body" id="ahg-debug-body" style="display:${STATE.menuDebug ? "flex" : "none"};flex-direction:column;gap:4px;padding-top:4px;">
                    ${Template.botao("ahg-dbg-entrada", "Lembrete entrada", "⏰")}
                    ${Template.botao("ahg-dbg-almoco", "Lembrete almoço", "🍽️")}
                    ${Template.botao("ahg-dbg-retorno", "Retorno almoço", "🍽️")}
                    ${Template.botao("ahg-dbg-6h", "Limite turno (6h)", "⚠️")}
                    ${Template.botao("ahg-dbg-8h", "Meta diária (8h)", "✅")}
                    ${Template.botao("ahg-dbg-10h", "Limite dia (10h)", "⛔")}
                    ${Template.botao("ahg-dbg-ideal", "Saída ideal", "🏆")}
                    ${Template.botao("ahg-dbg-missed-8h", "Perdida — meta 8h", "📬")}
                    ${Template.botao("ahg-dbg-urgente", "Urgente (requer OK)", "🚨")}
                </div>
            </div>`;
    },

    registrarEventos(ctx) {
      document.getElementById("ahg-min")?.addEventListener("click", () => {
        document.getElementById("ahg-panel").style.display = "none";
        document.getElementById("ahg-fab").style.display = "flex";
        STATE.panelMinimized = true;
        PainelUI.salvar({ minimizado: true });
      });

      document
        .getElementById("ahg-status-toggle")
        ?.addEventListener("click", () => {
          STATE.statusExpandido = !STATE.statusExpandido;
          render();
        });

      document
        .getElementById("ahg-relatorios-toggle")
        ?.addEventListener("click", () => {
          const abrindo = !STATE.menuRelatorios;
          STATE.menuRelatorios = abrindo;

          // Lê o período do DOM neste instante
          const periodoAtual = DataHelper.getPeriodoVisivel();
          const periodoObj = DataHelper.getPeriodoObj(
            periodoAtual.ano,
            periodoAtual.mes,
          );

          const body = document.getElementById("ahg-relatorios-body");
          const toggle = document.getElementById("ahg-relatorios-toggle");

          if (body) body.style.display = abrindo ? "flex" : "none";
          if (toggle) {
            const lbl = toggle.querySelector(".a-lbl");
            const valEl = toggle.querySelector(".a-val");
            const seta = abrindo ? "▼" : "▶";
            if (lbl) lbl.textContent = `${seta} 📁 Relatórios`;
            if (valEl) valEl.textContent = periodoObj.descricao;
          }

          if (!abrindo) STATE.menuRelatorios = false;
        });

      document
        .getElementById("ahg-open-details-menu")
        ?.addEventListener("click", () => {
          // Lê o período do DOM no momento do clique
          const pv = DataHelper.getPeriodoVisivel();
          const po = DataHelper.getPeriodoObj(pv.ano, pv.mes);
          const dias = DOM.extrairDias(pv);
          const rel = Relatorio.gerarMensal(dias, po);
          Modal.abrir(rel);
        });

      document
        .getElementById("ahg-export-csv")
        ?.addEventListener("click", () => {
          // Lê o período do DOM no momento do clique
          const pv = DataHelper.getPeriodoVisivel();
          const po = DataHelper.getPeriodoObj(pv.ano, pv.mes);
          const dias = DOM.extrairDias(pv);
          const rel = Relatorio.gerarMensal(dias, po);
          Exportador.csv(rel);
        });

      document
        .getElementById("ahg-test-notif")
        ?.addEventListener("click", () => {
          notif(
            `teste-manual-${Date.now()}`,
            "🧪 Teste de Notificação",
            "Notificação disparada pelo painel Ahgora.",
            false,
            0,
          );
        });
      document
        .getElementById("ahg-open-manuais")
        ?.addEventListener("click", () => ManualModal.abrir());
      document
        .getElementById("ahg-open-ferias")
        ?.addEventListener("click", () => FeriasModal.abrir());
      document
        .getElementById("ahg-ferias-linha")
        ?.addEventListener("click", () => FeriasModal.abrir());
      document
        .getElementById("ahg-open-config")
        ?.addEventListener("click", () => ConfigModal.abrir());

      // ── Painel de debug (só registra se DEBUG_NOTIF estiver ativo) ──
      if (CONFIG.DEBUG_NOTIF) {
        document
          .getElementById("ahg-debug-toggle")
          ?.addEventListener("click", () => {
            STATE.menuDebug = !STATE.menuDebug;
            const body = document.getElementById("ahg-debug-body");
            const toggle = document.getElementById("ahg-debug-toggle");
            if (body) body.style.display = STATE.menuDebug ? "flex" : "none";
            if (toggle) {
              const lbl = toggle.querySelector(".a-lbl");
              if (lbl)
                lbl.textContent = `${STATE.menuDebug ? "▼" : "▶"} 🧪 Testes de notificação`;
            }
          });

        const dbgNotif = (id, title, body, urgente = false) =>
          notif(`dbg-${id}-${Date.now()}`, title, body, urgente, 0);

        document
          .getElementById("ahg-dbg-entrada")
          ?.addEventListener("click", () =>
            dbgNotif(
              "entrada",
              "⏰ Hora de bater ponto!",
              "Lembre de registrar sua entrada.",
              true,
            ),
          );

        document
          .getElementById("ahg-dbg-almoco")
          ?.addEventListener("click", () =>
            dbgNotif(
              "almoco",
              "🍽️ Hora do almoço!",
              "Não esqueça de bater o ponto de saída para o almoço.",
              true,
            ),
          );

        document
          .getElementById("ahg-dbg-retorno")
          ?.addEventListener("click", () =>
            dbgNotif(
              "retorno",
              "🍽️ Volta do almoço",
              "Já se passou 1h da saída para o almoço. Registre o retorno.",
              true,
            ),
          );

        document
          .getElementById("ahg-dbg-6h")
          ?.addEventListener("click", () =>
            dbgNotif(
              "6h",
              "⚠️ Limite de turno",
              "Você atingiu 6h de turno.",
              true,
            ),
          );

        document
          .getElementById("ahg-dbg-8h")
          ?.addEventListener("click", () =>
            dbgNotif("8h", "✅ Meta diária", "Você completou as 8h.", false),
          );

        document
          .getElementById("ahg-dbg-10h")
          ?.addEventListener("click", () =>
            dbgNotif(
              "10h",
              "⛔ Limite diário",
              "Atenção: 10h atingidas.",
              true,
            ),
          );

        document
          .getElementById("ahg-dbg-ideal")
          ?.addEventListener("click", () =>
            dbgNotif(
              "ideal",
              "🏆 Saída ideal",
              "Saldo semanal compensado.",
              false,
            ),
          );

        document
          .getElementById("ahg-dbg-missed-8h")
          ?.addEventListener("click", () =>
            dbgNotif(
              "missed-8h",
              "⚠️ Você já deveria ter saído",
              "Meta de 8h era às 18:00. Bata o ponto agora se ainda está trabalhando.",
              true,
            ),
          );

        document
          .getElementById("ahg-dbg-urgente")
          ?.addEventListener("click", () =>
            dbgNotif(
              "urgente",
              "🚨 Notificação urgente",
              "Esta notificação requer confirmação do usuário.",
              true,
            ),
          );
      }
    },
  };

  /* =========================================================
       Calendario — renderização no calendário, sem cálculos
    ========================================================= */

  const Calendario = {
    render(dias) {
      this.renderTotais(dias);
    },

    renderTotais(dias) {
      dias.forEach((d) => {
        d.elemento?.querySelector(".ahg-total-dia")?.remove();
        d.elemento?.querySelector(".ahg-manual-badge")?.remove();

        // Marca de batidas manuais
        if (d.manuais && d.manuais.length && d.elemento) {
          const b = document.createElement("div");
          b.className = "ahg-manual-badge";
          b.textContent = `✎ ${d.manuais.join(" · ")}`;
          b.title = `Batidas manuais (locais): ${d.manuais.join(", ")}`;
          d.elemento.appendChild(b);
        }

        const temBatidas = d.batidas.length > 0;
        if (!temBatidas || d.isFuture) return;

        const fechado = d.batidas.length % 2 === 0;
        const aberto = !fechado;

        let minutosExibir;
        if (aberto && !d.isToday) {
          let somaFechados = 0;
          for (let i = 0; i + 1 < d.batidas.length; i += 2) {
            const e = Hora.toMin(d.batidas[i]);
            const s = Hora.toMin(d.batidas[i + 1]);
            if (e !== null && s !== null) somaFechados += s - e;
          }
          minutosExibir = somaFechados;
        } else {
          minutosExibir = d.trabalhado;
        }

        const el = document.createElement("div");
        el.className = aberto
          ? "ahg-total-dia ahg-total-dia--aberto"
          : "ahg-total-dia";
        el.textContent = Hora.fmtMin(minutosExibir);
        if (aberto) el.title = "Turno em aberto — total parcial";
        d.elemento.appendChild(el);
      });
    },
  };

  /* =========================================================
       Modal — detalhamento mensal com scroll e semanas
    ========================================================= */

  const Modal = {
    abrir(relatorio) {
      document.getElementById("ahg-details")?.remove();

      const modal = document.createElement("div");
      modal.id = "ahg-details";
      modal.style.cssText =
        "position:fixed;inset:0;background:rgba(0,0,0,.7);z-index:999999;display:flex;align-items:center;justify-content:center;";

      const box = document.createElement("div");
      box.style.cssText =
        "width:min(900px,95vw);max-height:90vh;overflow-y:auto;overflow-x:auto;background:#111827;border-radius:14px;padding:20px;color:#dde;font-family:Segoe UI,sans-serif;";
      box.innerHTML = this.buildConteudo(relatorio);

      modal.appendChild(box);
      document.body.appendChild(modal);

      document.getElementById("ahg-close-details").onclick = () =>
        modal.remove();
      modal.onclick = (e) => {
        if (e.target === modal) modal.remove();
      };
    },

    buildConteudo(relatorio) {
      const { semanas, resumo } = relatorio;
      let html = `
                <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:16px;">
                    <h2 style="margin:0;">📊 Detalhamento — ${resumo.periodo.descricao}</h2>
                    <button id="ahg-close-details">Fechar</button>
                </div>
                <p style="color:#7880aa;font-size:12px;margin:0 0 8px;">
                    Realizado: <strong>${Hora.fmtMin(resumo.totalMes)}</strong> &nbsp;|&nbsp;
                    Saldo: <strong>${Hora.fmtMin(resumo.saldoMes)}</strong> &nbsp;|&nbsp;
                    Dias: <strong>${resumo.diasRegistrados}</strong>
                </p>
                <p style="color:#555880;font-size:11px;margin:0 0 16px;">
                    ⚪ Tolerância de ±${CONFIG.TOLERANCIA}min — saldo dentro desse intervalo não é contabilizado
                </p>
            `;

      semanas.forEach((sem) => {
        html += `
                    <h3 style="color:#b9a9ff;margin:12px 0 6px;">Semana ${sem.semana}</h3>
                    <table style="width:100%;border-collapse:collapse;margin-bottom:4px;">
                        <thead>
                            <tr style="color:#7880aa;font-size:11px;">
                                <th style="text-align:left;padding:5px 4px;">Dia</th>
                                <th style="text-align:left;padding:5px 4px;">Data</th>
                                <th style="text-align:right;padding:5px 4px;">Trabalhado</th>
                                <th style="text-align:right;padding:5px 4px;">Saldo dia</th>
                            </tr>
                        </thead>
                        <tbody>
                `;

        sem.itens.forEach((r) => {
          if (r.emTolerancia) {
            // Linha com tolerância: cor neutra, tooltip explicativo
            const minutos = Math.abs(r.saldoDia);
            const sentido =
              r.saldoDia >= 0
                ? `+${Hora.fmtMin(r.saldoDia)}`
                : Hora.fmtMin(r.saldoDia);
            html += `
                            <tr title="Tolerância: ${sentido} (${minutos}min dentro do limite de ${CONFIG.TOLERANCIA}min — não contabilizado)"
                                style="opacity:0.6;cursor:help;">
                                <td style="padding:4px;">${DataHelper.DIAS_SEMANA_CURTO[r.data.getDay()]}</td>
                                <td style="padding:4px;">${DataHelper.fmtData(r.data)}</td>
                                <td style="text-align:right;padding:4px;">${Hora.fmtMin(r.trabalhado)}</td>
                                <td style="text-align:right;padding:4px;color:#555880;">
                                    ${sentido} <span style="font-size:10px;">⚪</span>
                                </td>
                            </tr>
                        `;
          } else {
            const corSaldo = r.saldoDia >= 0 ? "#3ddc84" : "#ff6b6b";
            html += `
                            <tr>
                                <td style="padding:4px;">${DataHelper.DIAS_SEMANA_CURTO[r.data.getDay()]}</td>
                                <td style="padding:4px;">${DataHelper.fmtData(r.data)}</td>
                                <td style="text-align:right;padding:4px;">${r.batidas.length > 0 ? Hora.fmtMin(r.trabalhado) : "—"}</td>
                                <td style="text-align:right;padding:4px;color:${corSaldo};">${r.isBusinessDay && r.batidas.length > 0 ? Hora.fmtMin(r.saldoDia) : "—"}</td>
                            </tr>
                        `;
          }
        });

        html += `
                        <tr style="background:#1f2937;font-weight:bold;">
                            <td colspan="2" style="padding:5px 4px;">Total semana ${sem.semana}</td>
                            <td style="text-align:right;padding:5px 4px;">${Hora.fmtMin(sem.totalTrabalhado)}</td>
                            <td style="text-align:right;padding:5px 4px;color:${sem.totalSaldo >= 0 ? "#3ddc84" : "#ff6b6b"};">${Hora.fmtMin(sem.totalSaldo)}</td>
                        </tr>
                        </tbody>
                    </table>
                    <div style="height:14px;"></div>
                `;
      });

      return html;
    },
  };

  /* =========================================================
   ManualModal — inserir / apagar batidas manuais
========================================================= */

  const ManualModal = {
    _data: null,
    _msg: null,
    _confirmando: null,

    abrir() {
      document.getElementById("ahg-manual-modal")?.remove();
      this._msg = null;
      this._confirmando = null;
      this._data = todayDateStr();

      const overlay = document.createElement("div");
      overlay.id = "ahg-manual-modal";
      overlay.style.cssText =
        "position:fixed;inset:0;background:rgba(0,0,0,.7);z-index:999999;display:flex;align-items:center;justify-content:center;";

      const box = document.createElement("div");
      box.style.cssText =
        "width:min(460px,95vw);max-height:90vh;overflow-y:auto;background:#111827;border-radius:14px;padding:20px;color:#dde;font-family:Segoe UI,sans-serif;";

      overlay.appendChild(box);
      document.body.appendChild(overlay);
      overlay.onclick = (e) => {
        if (e.target === overlay) overlay.remove();
      };

      this._desenhar(box, overlay);
    },

    _fmtData(d) {
      return d.split("-").reverse().join("/");
    },

    _desenhar(box, overlay) {
      const hoje = todayDateStr();

      // Horários que já aparecem no espelho (mês visível) — para sinalizar duplicidade
      const noEspelho = new Set();
      try {
        DOM.extrairDias(DataHelper.getPeriodoVisivel()).forEach((d) => {
          const ds = ManualPunches.dateStr(d.data);
          d.domBatidas.forEach((t) => noEspelho.add(`${ds}|${Hora.toMin(t)}`));
        });
      } catch {
        /* silent */
      }

      const inputCss =
        "background:#0f0f1e;color:#dde;border:1px solid #252545;border-radius:6px;padding:6px 8px;font-size:13px;color-scheme:dark;";
      const btnCss =
        "background:#3b2d82;color:#fff;border:none;border-radius:6px;padding:7px 12px;cursor:pointer;font-size:13px;";

      const lista = ManualPunches.listAll();
      const linhas = lista.length
        ? lista
            .map((p) => {
              const key = `${p.date}|${p.time}`;
              const duplicada = noEspelho.has(
                `${p.date}|${Hora.toMin(p.time)}`,
              );
              const confirmando = this._confirmando === key;
              return `
                <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;padding:6px 8px;border-radius:7px;background:rgba(255,255,255,.04);margin-bottom:4px;">
                    <span>${this._fmtData(p.date)} &nbsp;<strong style="color:#b9a9ff;">${p.time}</strong>
                        ${duplicada ? '<small style="color:#ffb347;"> · já consta no espelho</small>' : ""}</span>
                    <button data-del="${key}" style="background:${confirmando ? "#b91c1c" : "#2a2a45"};color:#fff;border:none;border-radius:6px;padding:5px 10px;cursor:pointer;font-size:12px;">
                        ${confirmando ? "Confirmar?" : "🗑 Apagar"}
                    </button>
                </div>`;
            })
            .join("")
        : '<p style="color:#555880;font-size:12px;margin:6px 0;">Nenhuma batida manual registrada.</p>';

      const msgHtml = this._msg
        ? `<div style="font-size:12px;margin:6px 0 10px;color:${this._msg.ok ? "#3ddc84" : "#ff6b6b"};">${this._msg.txt}</div>`
        : '<div style="height:10px;"></div>';
      this._msg = null;

      box.innerHTML = `
            <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px;">
                <h2 style="margin:0;font-size:17px;">✍️ Batidas manuais</h2>
                <button id="ahg-man-close" style="${btnCss}background:#2a2a45;">Fechar</button>
            </div>
            <p style="color:#7880aa;font-size:11.5px;margin:0 0 12px;">
                Use para batidas feitas por solicitação, que não aparecem no espelho.
                Ficam salvas apenas neste navegador e entram nos cálculos do dia.
            </p>
            <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:flex-end;">
                <label style="font-size:11px;color:#7880aa;display:flex;flex-direction:column;gap:3px;">Data
                    <input id="ahg-man-data" type="date" value="${this._data || hoje}" max="${hoje}" style="${inputCss}">
                </label>
                <label style="font-size:11px;color:#7880aa;display:flex;flex-direction:column;gap:3px;">Horário
                    <input id="ahg-man-hora" type="time" style="${inputCss}">
                </label>
                <button id="ahg-man-add" style="${btnCss}">＋ Adicionar</button>
            </div>
            ${msgHtml}
            <div style="font-size:10px;letter-spacing:1px;text-transform:uppercase;color:#444466;margin:4px 0 6px;font-weight:700;">Inseridas manualmente</div>
            ${linhas}
        `;

      box.querySelector("#ahg-man-close").onclick = () => overlay.remove();

      box.querySelector("#ahg-man-add").onclick = () => {
        const data = box.querySelector("#ahg-man-data").value;
        const hora = box.querySelector("#ahg-man-hora").value;
        this._data = data || hoje;
        this._confirmando = null;

        const r = ManualPunches.add(data, hora);
        this._msg = r.ok
          ? {
              ok: true,
              txt: `Batida ${hora} de ${this._fmtData(data)} adicionada.`,
            }
          : { ok: false, txt: r.erro };
        if (r.ok) render();
        this._desenhar(box, overlay);
      };

      // Apagar em duas etapas (sem confirm(), que pode ser bloqueado em iframe)
      box.querySelectorAll("[data-del]").forEach((btn) => {
        btn.onclick = () => {
          const key = btn.dataset.del;
          if (this._confirmando !== key) {
            this._confirmando = key;
            this._desenhar(box, overlay);
            return;
          }
          const [date, time] = key.split("|");
          ManualPunches.remove(date, time);
          this._confirmando = null;
          this._msg = {
            ok: true,
            txt: `Batida ${time} de ${this._fmtData(date)} removida.`,
          };
          render();
          this._desenhar(box, overlay);
        };
      });
    },
  };

  /* =========================================================
       Férias — datas, calendário de feriados (SP capital),
       regras do RH (FeriasRegras), store, modal e aviso
    ========================================================= */

  const FData = {
    p2: (n) => String(n).padStart(2, "0"),
    key(d) {
      return `${d.getFullYear()}-${this.p2(d.getMonth() + 1)}-${this.p2(d.getDate())}`;
    },
    parse(s) {
      if (!s || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return null;
      const [y, m, d] = s.split("-").map(Number);
      return new Date(y, m - 1, d);
    },
    add(d, n) {
      return new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
    },
    addYears(d, n) {
      return new Date(d.getFullYear() + n, d.getMonth(), d.getDate());
    },
    // b - a em dias
    diff(a, b) {
      return Math.round(
        (Date.UTC(b.getFullYear(), b.getMonth(), b.getDate()) -
          Date.UTC(a.getFullYear(), a.getMonth(), a.getDate())) /
          864e5,
      );
    },
    fmt(d) {
      return d
        ? `${this.p2(d.getDate())}/${this.p2(d.getMonth() + 1)}/${d.getFullYear()}`
        : "—";
    },
    fmtCurto(d) {
      return `${this.p2(d.getDate())}/${this.p2(d.getMonth() + 1)}`;
    },
    dow(d) {
      return DataHelper.DIAS_SEMANA_CURTO[d.getDay()];
    },
    hoje() {
      const n = new Date();
      return new Date(n.getFullYear(), n.getMonth(), n.getDate());
    },
  };

  const escHtml = (s) =>
    String(s ?? "").replace(
      /[&<>"']/g,
      (c) =>
        ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c],
    );

  /* ── Calendário de feriados ─────────────────────────────── */

  const FeriasCalendario = {
    // Domingo de Páscoa (algoritmo de Meeus/Jones/Butcher)
    pascoa(y) {
      const a = y % 19;
      const b = Math.floor(y / 100);
      const c = y % 100;
      const d = Math.floor(b / 4);
      const e = b % 4;
      const f = Math.floor((b + 8) / 25);
      const g = Math.floor((b - f + 1) / 3);
      const h = (19 * a + b - d - g + 15) % 30;
      const i = Math.floor(c / 4);
      const k = c % 4;
      const l = (32 + 2 * e + 2 * i - h - k) % 7;
      const m = Math.floor((a + 11 * h + 22 * l) / 451);
      const mes = Math.floor((h + l - 7 * m + 114) / 31);
      const dia = ((h + l - 7 * m + 114) % 31) + 1;
      return new Date(y, mes - 1, dia);
    },

    // Feriados padrão — São Paulo capital (nacionais + estadual + municipais)
    padroes(y) {
      const p = this.pascoa(y);
      const fx = (m, d) => new Date(y, m - 1, d);
      const fer = (id, nome, data) => ({ id, nome, data, tipo: "feriado" });
      const fac = (id, nome, data, ligado) => ({
        id,
        nome,
        data,
        tipo: "facultativo",
        padraoLigado: ligado,
      });
      return [
        fer("confraternizacao", "Confraternização Universal", fx(1, 1)),
        fer("aniversario-sp", "Aniversário de São Paulo", fx(1, 25)),
        fac("carnaval-seg", "Carnaval (segunda)", FData.add(p, -48), true),
        fac("carnaval-ter", "Carnaval (terça)", FData.add(p, -47), true),
        fac("cinzas", "Quarta-feira de Cinzas", FData.add(p, -46), false),
        fer("sexta-santa", "Sexta-feira Santa", FData.add(p, -2)),
        fer("tiradentes", "Tiradentes", fx(4, 21)),
        fer("trabalho", "Dia do Trabalho", fx(5, 1)),
        fer("corpus-christi", "Corpus Christi", FData.add(p, 60)),
        fer("revolucao-1932", "Revolução Constitucionalista", fx(7, 9)),
        fer("independencia", "Independência do Brasil", fx(9, 7)),
        fer("aparecida", "Nossa Senhora Aparecida", fx(10, 12)),
        fer("finados", "Finados", fx(11, 2)),
        fer("proclamacao", "Proclamação da República", fx(11, 15)),
        fer("consciencia-negra", "Consciência Negra", fx(11, 20)),
        fac("vespera-natal", "Véspera de Natal", fx(12, 24), false),
        fer("natal", "Natal", fx(12, 25)),
        fac("vespera-ano-novo", "Véspera de Ano Novo", fx(12, 31), false),
      ];
    },

    // cfg: { desativados: [id], facultativos: {id: bool}, custom: [{id,nome,data,recorrente}] }
    criar(cfg = {}) {
      const desativados = new Set(cfg.desativados || []);
      const facult = cfg.facultativos || {};
      const custom = cfg.custom || [];
      const anos = new Map();

      const mapaAno = (y) => {
        if (anos.has(y)) return anos.get(y);
        const m = new Map();
        const put = (key, item) => {
          const cur = m.get(key);
          // feriado ativo tem prioridade sobre facultativo
          if (!cur || (item.bloqueia && !cur.bloqueia)) m.set(key, item);
        };
        this.padroes(y).forEach((f) => {
          if (f.tipo === "feriado") {
            if (desativados.has(f.id)) return;
            put(FData.key(f.data), {
              nome: f.nome,
              tipo: "feriado",
              bloqueia: true,
              folga: true,
            });
          } else {
            const ligado = facult[f.id] ?? f.padraoLigado;
            if (!ligado) return;
            put(FData.key(f.data), {
              nome: f.nome,
              tipo: "facultativo",
              bloqueia: false,
              folga: true,
            });
          }
        });
        custom.forEach((c) => {
          let key = null;
          if (c.recorrente && /^\d{2}-\d{2}$/.test(c.data)) key = `${y}-${c.data}`;
          else if (!c.recorrente && c.data?.startsWith(`${y}-`)) key = c.data;
          if (!key) return;
          put(key, {
            nome: c.nome || "Feriado personalizado",
            tipo: "custom",
            bloqueia: true,
            folga: true,
          });
        });
        anos.set(y, m);
        return m;
      };

      const memo = new Map();
      return {
        info(d) {
          const k = FData.key(d);
          if (memo.has(k)) return memo.get(k);
          const f = mapaAno(d.getFullYear()).get(k) || null;
          const fds = d.getDay() === 0 || d.getDay() === 6;
          const r = {
            fds,
            feriado: f,
            folga: fds || !!f?.folga,
            bloqueia: !!f?.bloqueia,
          };
          memo.set(k, r);
          return r;
        },
      };
    },
  };

  /* ── Regras do RH (lógica pura, sem DOM) ────────────────── */

  const FeriasRegras = {
    ANTECEDENCIA: 45,
    INTERVALO_MIN: 7,
    MIN_PARTE: 5,
    MIN_MAIOR: 14,
    MAX_PARTES: 3,
    MAX_DIAS: 30,
    JANELA_SEM_FRACIONAR: 60,
    PRAZO_COMPULSORIO: 111,
    DIAS_ALTERAR_COMPULSORIO: 5,
    DIAS_INICIO_PERMITIDOS: [1, 2, 3], // seg, ter, qua

    // k-ésimo período aquisitivo a partir da admissão
    aquisitivo(adm, k) {
      const inicio = FData.addYears(adm, k);
      const vencimento = FData.add(FData.addYears(adm, k + 1), -1);
      const limite = FData.add(FData.addYears(adm, k + 2), -1);
      return {
        k,
        inicio,
        vencimento,
        limite,
        prazoCompulsorio: FData.add(limite, -this.PRAZO_COMPULSORIO),
      };
    },

    // Primeiro aquisitivo cujo limite de gozo ainda não passou
    kAuto(adm, hoje) {
      let k = 0;
      while (FData.diff(hoje, this.aquisitivo(adm, k).limite) < 0) k++;
      return k;
    },

    // Distribui o saldo informado entre os aquisitivos (FIFO)
    buckets(st, hoje) {
      const adm = FData.parse(st.admissao);
      if (!adm) return [];
      const saldo = Math.max(0, Math.min(60, Number(st.saldo) || 0));
      const kAuto = this.kAuto(adm, hoje);
      // Escolha manual só vale enquanto o aquisitivo ainda está dentro do prazo
      const manualValido =
        Number.isInteger(st.aqBase) &&
        st.aqBase >= 0 &&
        FData.diff(hoje, this.aquisitivo(adm, st.aqBase).limite) >= 0;
      const kBase = manualValido ? st.aqBase : kAuto;
      const agendadas = new Set(st.agendadas || []);
      const A = {
        ...this.aquisitivo(adm, kBase),
        saldo: saldo > 30 ? saldo - 30 : saldo,
        usou14: !!st.usou14,
        periodosUsados: Math.max(0, Math.min(2, Number(st.periodosUsados) || 0)),
        compulsorio: !!st.compulsorio,
      };
      const lista = [A];
      if (saldo > 30) {
        lista.push({
          ...this.aquisitivo(adm, kBase + 1),
          saldo: 30,
          usou14: false,
          periodosUsados: 0,
          compulsorio: false,
        });
      }
      // "Agendada": marcada à mão OU existe período aprovado dentro do prazo do aquisitivo
      const aprovados = (st.periodos || [])
        .filter((p) => p.confirmado)
        .map((p) => FData.parse(p.inicio))
        .filter(Boolean);
      lista.forEach(
        (b) =>
          (b.agendada =
            agendadas.has(FData.key(b.vencimento)) ||
            aprovados.some((d) => FData.diff(b.vencimento, d) > 0 && FData.diff(d, b.limite) >= 0)),
      );
      return lista;
    },

    // Motivos que impedem iniciar as férias no dia d (vazio = permitido)
    motivosInicio(d, cal, hoje) {
      const m = [];
      if (!this.DIAS_INICIO_PERMITIDOS.includes(d.getDay()))
        m.push("início só em segunda, terça ou quarta");
      const inf = cal.info(d);
      if (inf.bloqueia) m.push(`início em feriado (${inf.feriado.nome})`);
      for (let i = 1; i <= 2; i++) {
        const f = cal.info(FData.add(d, i));
        if (f.bloqueia) {
          m.push(`início nos 2 dias antes de feriado (${f.feriado.nome})`);
          break;
        }
      }
      if (hoje && FData.diff(hoje, d) < this.ANTECEDENCIA)
        m.push(`antecedência mínima de ${this.ANTECEDENCIA} dias`);
      return m;
    },

    // Folga emendada: férias + fins de semana/feriados encostados
    folga(ini, fim, cal) {
      let antes = 0;
      while (antes < 40 && cal.info(FData.add(ini, -(antes + 1))).folga) antes++;
      let depois = 0;
      while (depois < 40 && cal.info(FData.add(fim, depois + 1)).folga) depois++;
      const dias = FData.diff(ini, fim) + 1;
      const total = dias + antes + depois;
      const retorno = FData.add(fim, 1);
      return {
        antes,
        depois,
        total,
        eficiencia: total / dias,
        retorno,
        retornoEfetivo: FData.add(fim, depois + 1),
        primeiroDiaFolga: FData.add(ini, -antes),
      };
    },

    // Ainda dá para usar o restante respeitando 5/14/3 partes?
    // semFracionar: o restante vai de uma vez só (sem as regras de 5/14 dias)
    podeCompletar(restante, slots, precisa14, semFracionar = false) {
      if (restante === 0) return !precisa14 || semFracionar;
      if (slots <= 0) return false;
      if (semFracionar) return true;
      return precisa14 ? restante >= this.MIN_MAIOR : restante >= this.MIN_PARTE;
    },

    // Período cabe nas datas do aquisitivo (após o vencimento e até o limite)?
    cabeNoAquisitivo(b, ini, fim) {
      return FData.diff(b.vencimento, ini) > 0 && FData.diff(fim, b.limite) >= 0;
    },

    // Último dia para solicitar ao RH (45 dias antes do início)
    dataSolicitacao(ini) {
      return FData.add(ini, -this.ANTECEDENCIA);
    },

    // HTML curto "📨 solicitar até dd/mm/aaaa (faltam N dias)"
    htmlSolicitacao(ini, hoje) {
      const lim = this.dataSolicitacao(ini);
      const faltam = FData.diff(hoje, lim);
      const cor = faltam < 0 ? "#ff6b6b" : faltam <= 7 ? "#ffb347" : "#7dd3fc";
      const txt =
        faltam < 0
          ? `prazo encerrado há ${-faltam} dia(s)`
          : faltam === 0
            ? "último dia é hoje"
            : `faltam ${faltam} dia(s)`;
      return `<span style="color:${cor};">📨 solicitar ao RH até ${FData.dow(lim)} ${FData.fmt(lim)} (${txt})</span>`;
    },

    noJanela60(ini, b) {
      return FData.diff(ini, b.limite) <= this.JANELA_SEM_FRACIONAR;
    },

    // Conflito (sobreposição ou intervalo < 7 dias) com outros períodos
    conflito(ini, fim, outros) {
      for (const o of outros) {
        if (FData.diff(ini, o.fim) >= 0 && FData.diff(o.ini, fim) >= 0)
          return `sobrepõe o período de ${FData.fmtCurto(o.ini)}`;
        const gap =
          FData.diff(o.fim, ini) > 0
            ? FData.diff(o.fim, ini) - 1
            : FData.diff(fim, o.ini) - 1;
        if (gap < this.INTERVALO_MIN)
          return `intervalo de ${gap} dia(s) com o período de ${FData.fmtCurto(o.ini)} (mín. ${this.INTERVALO_MIN})`;
      }
      return null;
    },

    // Avalia toda a simulação
    avaliar(st, cal, hoje) {
      const buckets = this.buckets(st, hoje).map((b) => ({
        ...b,
        periodos: [],
        usado: 0,
        restante: b.saldo,
        erros: [],
        avisos: [],
      }));
      const periodos = (st.periodos || [])
        .map((p, idx) => {
          const ini = FData.parse(p.inicio);
          const dias = Math.max(1, Math.floor(Number(p.dias) || 0));
          return ini
            ? { idx, ini, dias, fim: FData.add(ini, dias - 1), aq: p.aq, confirmado: !!p.confirmado }
            : null;
        })
        .filter(Boolean)
        .sort((a, b) => a.ini - b.ini);

      // Atribuição: manual (p.aq = k) ou FIFO pelo primeiro aquisitivo em que
      // o período cabe (datas + saldo); sem encaixe, cai no primeiro com saldo.
      periodos.forEach((p) => {
        const cabe = (x) => this.cabeNoAquisitivo(x, p.ini, p.fim);
        let b = buckets.find((x) => Number.isInteger(p.aq) && x.k === p.aq);
        if (!b) b = buckets.find((x) => x.restante >= p.dias && cabe(x));
        if (!b) b = buckets.find((x) => x.restante > 0 && cabe(x));
        if (!b) b = buckets.find((x) => x.restante >= p.dias);
        if (!b) b = buckets.find((x) => x.restante > 0) || buckets[0];
        p.bucket = b || null;
        if (b) {
          p.restanteAntes = b.restante; // saldo do aquisitivo no momento deste período
          b.periodos.push(p);
          b.usado += p.dias;
          b.restante = b.saldo - b.usado;
        }
      });

      periodos.forEach((p, i) => {
        const erros = [];
        const b = p.bucket;
        erros.push(...this.motivosInicio(p.ini, cal, hoje));
        // Sem fracionamento (compulsório ou ≤60 dias do limite): o período tem que
        // levar todo o saldo restante naquele momento e ser o último do aquisitivo.
        p.semFracionar = !!b && (b.compulsorio || this.noJanela60(p.ini, b));
        const blocoUnico =
          p.semFracionar &&
          p.dias === p.restanteAntes &&
          b.periodos[b.periodos.length - 1] === p;
        if (p.dias < this.MIN_PARTE && !blocoUnico)
          erros.push(`mínimo de ${this.MIN_PARTE} dias por período`);
        if (p.dias > this.MAX_DIAS) erros.push(`máximo de ${this.MAX_DIAS} dias`);
        const outros = periodos.filter((_, j) => j !== i);
        const c = this.conflito(p.ini, p.fim, outros);
        if (c) erros.push(c);
        if (b) {
          if (FData.diff(b.vencimento, p.ini) <= 0)
            erros.push(`gozo só após o vencimento do aquisitivo (${FData.fmt(b.vencimento)})`);
          if (FData.diff(p.fim, b.limite) < 0)
            erros.push(`termina após o limite de gozo (${FData.fmt(b.limite)})`);
          if (p.semFracionar && !blocoUnico)
            erros.push(
              `sem fracionamento ${b.compulsorio ? "(compulsório – 2º período)" : `(≤ ${this.JANELA_SEM_FRACIONAR} dias do limite)`}: agende os ${Math.max(0, p.restanteAntes)} dias restantes de uma vez`,
            );
        } else {
          erros.push("sem saldo disponível");
        }
        p.erros = erros;
        p.metric = this.folga(p.ini, p.fim, cal);
      });

      buckets.forEach((b) => {
        const partes = b.periodosUsados + b.periodos.length;
        const tem14 = b.usou14 || b.periodos.some((p) => p.dias >= this.MIN_MAIOR);
        const ultimo = b.periodos[b.periodos.length - 1];
        // No bloco único (sem fracionar) a regra dos 14 dias não se aplica
        const fechouSemFracionar = !!ultimo?.semFracionar;
        const ateLimiteHoje = FData.diff(hoje, b.limite);
        const semFracionarAgora =
          b.compulsorio || (ateLimiteHoje >= 0 && ateLimiteHoje <= this.JANELA_SEM_FRACIONAR);
        if (b.restante < 0) b.erros.push(`excede o saldo em ${-b.restante} dia(s)`);
        if (partes > this.MAX_PARTES)
          b.erros.push(`máximo de ${this.MAX_PARTES} períodos (já usados + simulados = ${partes})`);
        if (b.periodos.length && b.restante === 0 && !tem14 && !fechouSemFracionar)
          b.erros.push(`um dos períodos precisa ter ${this.MIN_MAIOR}+ dias`);
        if (
          b.restante > 0 &&
          !this.podeCompletar(b.restante, this.MAX_PARTES - partes, !tem14, semFracionarAgora)
        )
          b.avisos.push(
            `o saldo restante de ${b.restante} dia(s) não poderá ser agendado respeitando as regras`,
          );

        const ateVenc = FData.diff(hoje, b.vencimento);
        if (ateVenc >= 0)
          b.avisos.push(`período ainda não venceu: gozo a partir de ${FData.fmt(FData.add(b.vencimento, 1))}`);
        const ateLimite = FData.diff(hoje, b.limite);
        if (ateLimite >= 0 && ateLimite <= this.JANELA_SEM_FRACIONAR && !b.compulsorio)
          b.avisos.push(
            `faltam ${ateLimite} dias para o limite: não é permitido fracionar — considere marcar "Compulsório – 2º período"`,
          );
        const atePrazo = FData.diff(hoje, b.prazoCompulsorio);
        // Com férias já agendadas para o aquisitivo, os avisos de compulsório somem
        if (b.agendada || b.saldo <= 0) {
          /* sem aviso */
        } else if (atePrazo >= 0 && atePrazo <= CONFIG.FERIAS.AVISO_DIAS_ANTES)
          b.avisos.push(
            `faltam ${atePrazo} dias para o agendamento compulsório (prazo ${FData.fmt(b.prazoCompulsorio)})`,
          );
        else if (atePrazo < 0 && atePrazo >= -this.DIAS_ALTERAR_COMPULSORIO)
          b.avisos.push(
            `agendamento compulsório provavelmente já feito — altere até ${FData.fmt(FData.add(b.prazoCompulsorio, this.DIAS_ALTERAR_COMPULSORIO))}`,
          );
        b.tem14 = tem14;
        b.partes = partes;
      });

      const ok = periodos.every((p) => !p.erros.length) && buckets.every((b) => !b.erros.length);
      return { buckets, periodos, ok };
    },

    // Janelas candidatas (início válido, duração d) de um aquisitivo
    _janelas(b, duracoes, cal, hoje, fixos, filtroMes) {
      const res = [];
      const ini0 = FData.add(hoje, this.ANTECEDENCIA);
      const ven1 = FData.add(b.vencimento, 1);
      let s = FData.diff(ini0, ven1) > 0 ? ven1 : ini0;
      const limite = b.limite;
      for (; FData.diff(s, limite) >= this.MIN_PARTE - 1; s = FData.add(s, 1)) {
        if (filtroMes !== null && filtroMes !== undefined && s.getMonth() !== filtroMes) continue;
        if (this.motivosInicio(s, cal, hoje).length) continue;
        for (const d of duracoes) {
          const fim = FData.add(s, d - 1);
          if (FData.diff(fim, limite) < 0) continue;
          if (this.conflito(s, fim, fixos)) continue;
          const m = this.folga(s, fim, cal);
          res.push({ ini: s, fim, dias: d, ...m });
        }
      }
      return res;
    },

    _ordenar(a, b) {
      return b.eficiencia - a.eficiencia || b.total - a.total || a.ini - b.ini;
    },

    // Ranking de janelas avulsas para o próximo período
    sugerir(st, cal, hoje, filtros = {}) {
      const av = this.avaliar(st, cal, hoje);
      const fixos = av.periodos;
      const out = [];
      av.buckets.forEach((b) => {
        const slots = this.MAX_PARTES - b.partes;
        if (b.restante <= 0 || slots <= 0) return;
        // Durações válidas fora da janela de 60 dias (fracionamento normal)
        const fracionavel = new Set();
        if (!b.compulsorio) {
          for (let d = this.MIN_PARTE; d <= Math.min(b.restante, this.MAX_DIAS); d++) {
            const tem14 = b.tem14 || d >= this.MIN_MAIOR;
            if (this.podeCompletar(b.restante - d, slots - 1, !tem14)) fracionavel.add(d);
          }
        }
        // Bloco único com todo o restante (compulsório ou dentro da janela de 60 dias)
        const bloco = b.restante <= this.MAX_DIAS ? b.restante : null;
        let duracoes = [...fracionavel];
        if (bloco && !fracionavel.has(bloco)) duracoes.push(bloco);
        if (filtros.dur) duracoes = duracoes.filter((d) => d === filtros.dur);
        if (!duracoes.length) return;
        this._janelas(b, duracoes, cal, hoje, fixos, filtros.mes)
          .filter((j) =>
            b.compulsorio || this.noJanela60(j.ini, b)
              ? j.dias === bloco
              : fracionavel.has(j.dias),
          )
          // não sugere antes de um período já simulado do mesmo aquisitivo
          // quando o bloco único precisa ser o último
          .filter(
            (j) =>
              !(b.compulsorio || this.noJanela60(j.ini, b)) ||
              b.periodos.every((p) => p.fim < j.ini),
          )
          .forEach((j) => out.push({ ...j, k: b.k }));
      });
      // uma sugestão por data de início (a melhor duração para aquele dia)
      const vistos = new Set();
      return out
        .sort((a, b) => this._ordenar(a, b))
        .filter((j) => {
          const k = FData.key(j.ini);
          if (vistos.has(k)) return false;
          vistos.add(k);
          return true;
        })
        .slice(0, filtros.limite || 10);
    },

    // Partições do saldo em até `slots` partes (5..30, uma ≥14 se preciso)
    _particoes(r, slots, precisa14) {
      const res = [];
      const rec = (rest, max, parts) => {
        if (rest === 0) {
          if (!precisa14 || parts.some((p) => p >= this.MIN_MAIOR)) res.push(parts);
          return;
        }
        if (parts.length >= slots) return;
        for (let p = Math.min(max, rest, this.MAX_DIAS); p >= this.MIN_PARTE; p--) {
          rec(rest - p, p, [...parts, p]);
        }
      };
      rec(r, this.MAX_DIAS, []);
      return res;
    },

    _permutacoes(arr) {
      if (arr.length <= 1) return [arr];
      const seen = new Set();
      const out = [];
      arr.forEach((x, i) => {
        if (seen.has(x)) return;
        seen.add(x);
        const rest = arr.filter((_, j) => j !== i);
        this._permutacoes(rest).forEach((p) => out.push([x, ...p]));
      });
      return out;
    },

    // Plano que usa todo o saldo maximizando a folga total
    planoOtimo(st, cal, hoje) {
      const av = this.avaliar(st, cal, hoje);
      const fixos = [...av.periodos];
      const plano = [];
      const naoAlocados = [];
      const TOP = 15;
      const TOP_JANELA = 5;

      for (const b of av.buckets) {
        const slots = this.MAX_PARTES - b.partes;
        if (b.restante <= 0) continue;
        const falha = () =>
          naoAlocados.push({ k: b.k, dias: b.restante, inicio: b.inicio, vencimento: b.vencimento });
        if (slots <= 0) {
          falha();
          continue;
        }
        const bloco = b.restante <= this.MAX_DIAS ? b.restante : null;
        let parts = b.compulsorio
          ? bloco
            ? [[bloco]]
            : []
          : this._particoes(b.restante, slots, !b.tem14);
        // Bloco único (útil dentro da janela de 60 dias, onde não se fraciona)
        const blocoSoNaJanela =
          !b.compulsorio && bloco && !parts.some((p) => p.length === 1);
        if (blocoSoNaJanela) parts = [...parts, [bloco]];
        if (!parts.length) {
          falha();
          continue;
        }

        const ultimoSimulado = b.periodos[b.periodos.length - 1];
        const naJanela = (j) => b.compulsorio || this.noJanela60(j.ini, b);
        const tamanhos = [...new Set(parts.flat())];
        const porTam = new Map();
        tamanhos.forEach((d) => {
          const js = this._janelas(b, [d], cal, hoje, fixos, null).sort(
            (x, y) => y.total - x.total || x.ini - y.ini,
          );
          porTam.set(d, [
            ...js.filter((j) => !naJanela(j)).slice(0, TOP),
            ...js.filter((j) => naJanela(j)).slice(0, TOP_JANELA),
          ]);
        });

        let melhor = null;
        const dfs = (ordem, i, escolhidos, soma) => {
          if (i === ordem.length) {
            // bloco único só vale dentro da janela de 60 dias / compulsório
            if (blocoSoNaJanela && ordem.length === 1 && !naJanela(escolhidos[0])) return;
            if (
              !melhor ||
              soma > melhor.soma ||
              (soma === melhor.soma && escolhidos.length < melhor.itens.length)
            )
              melhor = { soma, itens: [...escolhidos] };
            return;
          }
          for (const j of porTam.get(ordem[i]) || []) {
            const prev = escolhidos[escolhidos.length - 1];
            if (prev && FData.diff(prev.fim, j.ini) - 1 < this.INTERVALO_MIN) continue;
            // Sem fracionar: dentro da janela só o último bloco (que leva o restante),
            // e depois de qualquer período já simulado deste aquisitivo
            if (naJanela(j)) {
              if (i !== ordem.length - 1) continue;
              if (ultimoSimulado && ultimoSimulado.fim >= j.ini) continue;
            }
            escolhidos.push(j);
            dfs(ordem, i + 1, escolhidos, soma + j.total);
            escolhidos.pop();
          }
        };
        parts.forEach((p) => this._permutacoes(p).forEach((ordem) => dfs(ordem, 0, [], 0)));
        if (!melhor) {
          falha();
          continue;
        }
        melhor.itens.forEach((j) => {
          plano.push({ ...j, k: b.k });
          fixos.push(j);
        });
      }
      return {
        itens: plano,
        naoAlocados,
        diasFerias: plano.reduce((s, j) => s + j.dias, 0),
        totalFolga: plano.reduce((s, j) => s + j.total, 0),
      };
    },
  };

  /* ── Persistência ───────────────────────────────────────── */

  const FeriasStore = {
    KEY: "ahg_ferias_v1",
    padrao() {
      return {
        admissao: "",
        saldo: 30,
        usou14: false,
        periodosUsados: 0,
        compulsorio: false,
        aqBase: null,
        agendadas: [], // vencimentos (YYYY-MM-DD) com férias já agendadas
        periodos: [], // [{inicio, dias, aq?}]
        cal: { desativados: [], facultativos: {}, custom: [] },
      };
    },
    load() {
      const s = SharedStore.get(this.KEY, null);
      const p = this.padrao();
      return s ? { ...p, ...s, cal: { ...p.cal, ...(s.cal || {}) } } : p;
    },
    save(st) {
      SharedStore.set(this.KEY, st);
    },
  };

  /* ── Aviso de agendamento compulsório (após a 1ª batida) ─ */

  const FeriasAviso = {
    KEY_DIA: "ahg_ferias_aviso_dia",

    checar(nBatidasHoje) {
      try {
        if (!CONFIG.FERIAS.AVISO_ATIVO || nBatidasHoje < 1) return;
        const hojeStr = todayDateStr();
        if (SharedStore.get(this.KEY_DIA, null) === hojeStr) return;
        const st = FeriasStore.load();
        const hoje = FData.hoje();
        const msgs = [];
        FeriasRegras.buckets(st, hoje).forEach((b) => {
          // já agendadas ou sem saldo naquele aquisitivo: nada a avisar
          if (b.agendada || b.saldo <= 0) return;
          const d = FData.diff(hoje, b.prazoCompulsorio);
          const aq = `${FData.fmt(b.inicio)}–${FData.fmt(b.vencimento)}`;
          if (d >= 0 && d <= CONFIG.FERIAS.AVISO_DIAS_ANTES) {
            msgs.push(
              `Faltam ${d} dia(s) para o agendamento compulsório (prazo ${FData.fmt(b.prazoCompulsorio)}) do aquisitivo ${aq}. Avalie se precisa agendar.`,
            );
          } else if (d < 0 && d >= -FeriasRegras.DIAS_ALTERAR_COMPULSORIO) {
            const ate = FData.add(b.prazoCompulsorio, FeriasRegras.DIAS_ALTERAR_COMPULSORIO);
            msgs.push(
              `O sistema provavelmente já agendou suas férias (aquisitivo ${aq}). Você tem até ${FData.fmt(ate)} para alterar.`,
            );
          }
        });
        if (!msgs.length) return;
        notif(`ferias-${hojeStr}`, "🏖️ Férias — agendamento compulsório", msgs.join("\n"), true, 0, {
          acao: "ferias",
        });
        // marca o dia só depois de disparar (se notif falhar, tenta de novo)
        SharedStore.set(this.KEY_DIA, hojeStr);
      } catch (e) {
        console.warn("[AHGORA PANEL] aviso de férias falhou:", e);
      }
    },
  };

  /* ── DiaTrabalho — feriados + férias confirmadas no simulador ─
       Usado para não mandar lembretes de entrada/almoço em dias
       de folga e para mostrar as próximas férias no painel.
  ─────────────────────────────────────────────────────────── */

  const DiaTrabalho = {
    _cache: null, // { key, ts, valor }

    // Períodos simulados como [{ini, fim, dias, confirmado}], ordenados
    periodos(st = FeriasStore.load()) {
      return (st.periodos || [])
        .map((p) => {
          const ini = FData.parse(p.inicio);
          const dias = Math.max(1, Math.floor(Number(p.dias) || 0));
          return ini ? { ini, fim: FData.add(ini, dias - 1), dias, confirmado: !!p.confirmado } : null;
        })
        .filter(Boolean)
        .sort((a, b) => a.ini - b.ini);
    },

    ehDiaDeTrabalho(data) {
      const d = new Date(data.getFullYear(), data.getMonth(), data.getDate());
      const key = FData.key(d);
      // cache de 60s: chamado a cada tick pelo motor reserva
      if (this._cache && this._cache.key === key && Date.now() - this._cache.ts < 60000)
        return this._cache.valor;
      let valor = true;
      try {
        const st = FeriasStore.load();
        const cal = FeriasCalendario.criar(st.cal);
        if (cal.info(d).folga) valor = false;
        else if (
          this.periodos(st).some(
            (p) => p.confirmado && FData.diff(p.ini, d) >= 0 && FData.diff(d, p.fim) >= 0,
          )
        )
          valor = false;
      } catch {
        valor = d.getDay() !== 0 && d.getDay() !== 6;
      }
      this._cache = { key, ts: Date.now(), valor };
      return valor;
    },

    // Próximo período (em andamento ou futuro): confirmados têm prioridade
    proximas(hoje = FData.hoje()) {
      const futuros = this.periodos().filter((p) => FData.diff(hoje, p.fim) >= 0);
      return futuros.find((p) => p.confirmado) || futuros[0] || null;
    },
  };

  /* ── Modal do simulador ─────────────────────────────────── */

  const FeriasModal = {
    _ui: null,

    abrir() {
      document.getElementById("ahg-ferias-modal")?.remove();
      const hoje = FData.hoje();
      this._ui = {
        ano: hoje.getFullYear(),
        novoInicio: null,
        novoDias: 10,
        filtroMes: "",
        filtroDur: "",
        plano: null,
        feriadosAberto: false,
        msg: null,
      };
      const st = FeriasStore.load();
      const adm = FData.parse(st.admissao);
      if (adm) {
        const b = FeriasRegras.buckets(st, hoje)[0];
        const ref = FData.diff(hoje, b.vencimento) > 0 ? b.vencimento : FData.add(hoje, 45);
        this._ui.ano = ref.getFullYear();
      }

      const overlay = document.createElement("div");
      overlay.id = "ahg-ferias-modal";
      overlay.style.cssText =
        "position:fixed;inset:0;background:rgba(0,0,0,.7);z-index:999999;display:flex;align-items:center;justify-content:center;";
      const box = document.createElement("div");
      box.style.cssText =
        "width:min(1120px,96vw);max-height:92vh;overflow-y:auto;background:#111827;border-radius:14px;padding:18px 20px;color:#dde;font-family:Segoe UI,sans-serif;font-size:13px;";
      overlay.appendChild(box);
      document.body.appendChild(overlay);
      // Fecha só se o clique começou E terminou no fundo (arrastar uma seleção
      // de dentro da caixa para fora não fecha); Esc também fecha.
      let downNoFundo = false;
      overlay.onmousedown = (e) => (downNoFundo = e.target === overlay);
      overlay.onclick = (e) => {
        if (e.target === overlay && downNoFundo) this.fechar();
      };
      this._onKey = (e) => {
        if (e.key === "Escape") this.fechar();
      };
      document.addEventListener("keydown", this._onKey);
      this._box = box;
      this._overlay = overlay;
      this._bind(box);
      this._desenhar();
    },

    fechar() {
      this._overlay?.remove();
      if (this._onKey) document.removeEventListener("keydown", this._onKey);
      this._onKey = null;
      this._overlay = null;
      this._box = null;
    },

    // Identifica o campo focado para restaurá-lo depois do re-render
    _seletorFoco() {
      const el = document.activeElement;
      if (!el || !this._box?.contains(el)) return null;
      const attrs = ["data-campo", "data-campo-ui", "data-dias", "data-aq", "id"];
      for (const a of attrs) {
        const v = el.getAttribute(a);
        if (v !== null) {
          let pos = null;
          try {
            pos = el.selectionStart;
          } catch {
            /* input date/number não tem seleção */
          }
          return { sel: `[${a}="${CSS.escape(v)}"]`, pos };
        }
      }
      return null;
    },

    _st() {
      return FeriasStore.load();
    },

    _salvar(st) {
      FeriasStore.save(st);
      this._ui.plano = null;
      DiaTrabalho._cache = null;
      try {
        render(); // linha "próximas férias" do painel
      } catch {
        /* silent */
      }
      this._desenhar();
    },

    _css: {
      input:
        "background:#0f0f1e;color:#dde;border:1px solid #252545;border-radius:6px;padding:5px 7px;font-size:12.5px;color-scheme:dark;",
      btn: "background:#3b2d82;color:#fff;border:none;border-radius:6px;padding:6px 11px;cursor:pointer;font-size:12.5px;",
      btn2: "background:#2a2a45;color:#fff;border:none;border-radius:6px;padding:5px 9px;cursor:pointer;font-size:12px;",
      sec: "font-size:10px;letter-spacing:1px;text-transform:uppercase;color:#7880aa;margin:16px 0 6px;font-weight:700;",
      lbl: "font-size:11px;color:#7880aa;display:flex;flex-direction:column;gap:3px;",
      card: "background:rgba(255,255,255,.04);border-radius:9px;padding:10px 12px;",
    },

    _marcos: {
      liberado: "#38bdf8",
      janela60: "#facc15",
      compulsorio: "#f97316",
      limite: "#ef4444",
    },

    // Prévia de todas as durações (5–30) para o início escolhido: folga total,
    // eficiência e se a simulação continuaria válida. Clique escolhe a duração.
    _htmlDuracoes(st, cal, hoje, ini, av) {
      const ui = this._ui;
      const itens = [];
      for (let d = FeriasRegras.MIN_PARTE; d <= FeriasRegras.MAX_DIAS; d++) {
        const fim = FData.add(ini, d - 1);
        const m = FeriasRegras.folga(ini, fim, cal);
        let valido = true;
        if (av) {
          const teste = { ...st, periodos: [...(st.periodos || []), { inicio: FData.key(ini), dias: d }] };
          const r = FeriasRegras.avaliar(teste, cal, hoje);
          const p = r.periodos.find((x) => x.idx === teste.periodos.length - 1);
          valido = !!p && !p.erros.length && (p.bucket?.restante ?? 0) >= 0;
        }
        itens.push({ d, total: m.total, ef: m.total / d, valido });
      }
      const validos = itens.filter((x) => x.valido);
      const melhorEf = validos.reduce((a, x) => (!a || x.ef > a.ef ? x : a), null);
      const melhorTotal = validos.reduce((a, x) => (!a || x.total - x.d > a.total - a.d ? x : a), null);
      const chips = itens
        .map((x) => {
          const sel = x.d === ui.novoDias;
          const tag = x === melhorEf ? " ⭐" : x === melhorTotal ? " 🏝️" : "";
          const bg = sel ? "#6d28d9" : x.valido ? "rgba(61,220,132,.12)" : "rgba(255,107,107,.08)";
          const cor = x.valido ? "#dde" : "#8a6070";
          return `<button data-dur="${x.d}" title="${x.d} dias de férias → ${x.total} de folga (${x.ef.toFixed(2)}x)${x.valido ? "" : " · viola alguma regra"}" style="background:${bg};color:${cor};border:1px solid ${x.valido ? "#2f6f4f" : "#4a2a35"};border-radius:6px;padding:3px 6px;font-size:11px;cursor:pointer;line-height:1.25;">${x.d}d<br><strong>${x.total}</strong>${tag}</button>`;
        })
        .join("");
      return `
        <div style="font-size:11px;color:#7880aa;margin:8px 0 4px;">Durações a partir deste dia (dias de férias / <strong>dias de folga</strong>) · ⭐ melhor eficiência · 🏝️ mais folga extra · vermelho = viola regra</div>
        <div style="display:flex;gap:4px;flex-wrap:wrap;">${chips}</div>`;
    },

    _cores: {
      fds: "#1f2937",
      feriado: "#7f1d1d",
      facultativo: "#7c4a03",
      ferias: "#15803d",
      folga: "#14532d",
      novo: "#6d28d9",
    },

    _desenhar() {
      const box = this._box;
      if (!box) return;
      const ui = this._ui;
      const st = this._st();
      const hoje = FData.hoje();
      const cal = FeriasCalendario.criar(st.cal);
      const temAdm = !!FData.parse(st.admissao);
      const av = temAdm ? FeriasRegras.avaliar(st, cal, hoje) : null;
      const c = this._css;

      // Preserva foco, rolagem e o que foi digitado no formulário de dia personalizado
      const foco = this._seletorFoco();
      const scroll = box.scrollTop;
      const cdata = box.querySelector("#ahg-fer-cdata");
      if (cdata) {
        ui.customForm = {
          data: cdata.value,
          nome: box.querySelector("#ahg-fer-cnome")?.value || "",
          rec: !!box.querySelector("#ahg-fer-crec")?.checked,
        };
      }

      box.innerHTML = `
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;">
          <h2 style="margin:0;font-size:17px;">🏖️ Simulador de férias</h2>
          <div style="display:flex;gap:6px;">
            <button data-act="limpar" style="${c.btn2}">Limpar simulação</button>
            <button data-act="fechar" style="${c.btn2}">Fechar</button>
          </div>
        </div>
        ${this._htmlEntrada(st, hoje)}
        ${ui.msg ? `<div style="margin-top:8px;font-size:12px;color:${ui.msg.ok ? "#3ddc84" : "#ff6b6b"};">${escHtml(ui.msg.txt)}</div>` : ""}
        ${av ? this._htmlBuckets(av, st) : `<p style="color:#ffb347;margin:12px 0;">Informe a data de admissão para validar as regras e receber sugestões.</p>`}
        ${av ? this._htmlPeriodos(av) : ""}
        ${this._htmlCalendario(st, cal, hoje, av)}
        ${av ? this._htmlSugestoes(st, cal, hoje, av) : ""}
        ${this._htmlFeriados(st)}
      `;
      ui.msg = null;
      box.scrollTop = scroll;
      if (foco) {
        const el = box.querySelector(foco.sel);
        if (el) {
          el.focus();
          try {
            if (foco.pos !== null && foco.pos !== undefined) el.setSelectionRange(foco.pos, foco.pos);
          } catch {
            /* silent */
          }
        }
      }
    },

    _htmlEntrada(st, hoje) {
      const c = this._css;
      const adm = FData.parse(st.admissao);
      let aqSelect = "";
      if (adm) {
        const kAuto = FeriasRegras.kAuto(adm, hoje);
        const opts = [kAuto - 1, kAuto, kAuto + 1]
          .filter((k) => k >= 0)
          .map((k) => {
            const a = FeriasRegras.aquisitivo(adm, k);
            const sel = st.aqBase === k ? "selected" : "";
            return `<option value="${k}" ${sel}>${FData.fmt(a.inicio)} – ${FData.fmt(a.vencimento)}</option>`;
          })
          .join("");
        aqSelect = `
          <label style="${c.lbl}">Saldo refere-se ao aquisitivo
            <select data-campo="aqBase" style="${c.input}">
              <option value="" ${Number.isInteger(st.aqBase) ? "" : "selected"}>Automático (mais antigo em aberto)</option>
              ${opts}
            </select>
          </label>`;
      }
      return `
        <div style="display:flex;gap:12px;flex-wrap:wrap;align-items:flex-end;${c.card}">
          <label style="${c.lbl}">Data de admissão
            <input data-campo="admissao" type="date" value="${escHtml(st.admissao)}" style="${c.input}">
          </label>
          <label style="${c.lbl}">Saldo de dias
            <input data-campo="saldo" type="number" min="0" max="60" value="${Number(st.saldo) || 0}" style="${c.input}width:70px;">
          </label>
          <label style="${c.lbl}">Períodos já usados
            <select data-campo="periodosUsados" style="${c.input}">
              ${[0, 1, 2].map((n) => `<option value="${n}" ${Number(st.periodosUsados) === n ? "selected" : ""}>${n}</option>`).join("")}
            </select>
          </label>
          <label style="font-size:12px;display:flex;gap:5px;align-items:center;cursor:pointer;">
            <input data-campo="usou14" type="checkbox" ${st.usou14 ? "checked" : ""}> Já usei um período de 14+ dias
          </label>
          <label style="font-size:12px;display:flex;gap:5px;align-items:center;cursor:pointer;" title="Sem fracionamento: só 30 dias corridos ou o saldo total de uma vez">
            <input data-campo="compulsorio" type="checkbox" ${st.compulsorio ? "checked" : ""}> Compulsório – 2º período adquirido
          </label>
          ${aqSelect}
        </div>`;
    },

    _htmlBuckets(av, st) {
      const c = this._css;
      const cards = av.buckets
        .map((b) => {
          const agendada = (st.agendadas || []).includes(FData.key(b.vencimento));
          const linhas = [
            ["Aquisitivo", `${FData.fmt(b.inicio)} – ${FData.fmt(b.vencimento)}`],
            ["Limite de gozo", FData.fmt(b.limite)],
            ["Prazo compulsório (−111 dias)", FData.fmt(b.prazoCompulsorio)],
            ["Saldo / simulado / restante", `${b.saldo} / ${b.usado} / <strong style="color:${b.restante < 0 ? "#ff6b6b" : "#3ddc84"}">${b.restante}</strong> dias`],
            ["Períodos (usados + simulados)", `${b.partes} de ${FeriasRegras.MAX_PARTES}${b.tem14 ? " · 14+ ok" : " · falta um de 14+"}`],
          ]
            .map(([k, v]) => `<div style="display:flex;justify-content:space-between;gap:10px;"><span style="color:#7880aa;">${k}</span><span>${v}</span></div>`)
            .join("");
          const msgs = [
            ...b.erros.map((e) => `<div style="color:#ff6b6b;">❌ ${escHtml(e)}</div>`),
            ...b.avisos.map((e) => `<div style="color:#ffb347;">⚠️ ${escHtml(e)}</div>`),
          ].join("");
          return `
            <div style="${c.card}flex:1;min-width:280px;display:flex;flex-direction:column;gap:3px;">
              ${linhas}
              ${msgs ? `<div style="margin-top:5px;font-size:12px;display:flex;flex-direction:column;gap:2px;">${msgs}</div>` : ""}
              <label style="font-size:12px;display:flex;gap:5px;align-items:center;margin-top:6px;cursor:pointer;">
                <input type="checkbox" data-agendada="${FData.key(b.vencimento)}" ${agendada ? "checked" : ""}> Férias já agendadas para este período (silencia o aviso)
              </label>
            </div>`;
        })
        .join("");
      return `<div style="${c.sec}">Períodos aquisitivos</div><div style="display:flex;gap:10px;flex-wrap:wrap;">${cards}</div>`;
    },

    _htmlPeriodos(av) {
      const c = this._css;
      const multi = av.buckets.length > 1;
      const linhas = av.periodos.length
        ? av.periodos
            .map((p) => {
              const m = p.metric;
              const ok = !p.erros.length;
              const aqSel = multi
                ? `<select data-aq="${p.idx}" style="${c.input}padding:2px 4px;font-size:11.5px;">
                     <option value="">FIFO</option>
                     ${av.buckets.map((b) => `<option value="${b.k}" ${p.aq === b.k ? "selected" : ""}>Aq. ${FData.fmt(b.inicio).slice(-4)}/${FData.fmt(b.vencimento).slice(-4)}</option>`).join("")}
                   </select>`
                : "";
              const retEf =
                FData.diff(m.retorno, m.retornoEfetivo) > 0
                  ? ` <span style="color:#7880aa;">(efetivo ${FData.dow(m.retornoEfetivo)} ${FData.fmt(m.retornoEfetivo)})</span>`
                  : "";
              return `
                <div style="${c.card}margin-bottom:5px;border-left:3px solid ${ok ? "#3ddc84" : "#ff6b6b"};">
                  <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
                    <span>${ok ? "✅" : "❌"} <strong>${FData.dow(p.ini)} ${FData.fmt(p.ini)}</strong> → ${FData.dow(p.fim)} ${FData.fmt(p.fim)}
                      · <strong style="color:#b9a9ff;">${p.dias}</strong> dias de férias
                      · <strong style="color:#3ddc84;">${m.total}</strong> dias de folga
                      · eficiência ${m.eficiencia.toFixed(2)}x
                      · retorno ${FData.dow(m.retorno)} ${FData.fmt(m.retorno)}${retEf}
                      <br>${FeriasRegras.htmlSolicitacao(p.ini, FData.hoje())}</span>
                    <span style="display:flex;gap:5px;align-items:center;">
                      <label title="Marcado: o painel considera estes dias como férias (sem lembretes de ponto)" style="font-size:11.5px;display:flex;gap:3px;align-items:center;cursor:pointer;">
                        <input type="checkbox" data-conf="${p.idx}" ${p.confirmado ? "checked" : ""}> aprovada
                      </label>
                      ${aqSel}
                      <input type="number" min="1" max="30" value="${p.dias}" data-dias="${p.idx}" style="${c.input}width:52px;padding:2px 4px;">
                      <button data-rem="${p.idx}" style="${c.btn2}">🗑</button>
                    </span>
                  </div>
                  ${p.erros.length ? `<div style="color:#ff6b6b;font-size:12px;margin-top:4px;">${p.erros.map(escHtml).join(" · ")}</div>` : ""}
                </div>`;
            })
            .join("")
        : `<p style="color:#555880;font-size:12px;margin:4px 0;">Nenhum período simulado. Clique num dia de início válido no calendário (borda roxa) ou use as sugestões.</p>`;
      const totFerias = av.periodos.reduce((s, p) => s + p.dias, 0);
      const totFolga = av.periodos.reduce((s, p) => s + p.metric.total, 0);
      return `
        <div style="${c.sec}">Simulação</div>
        ${linhas}
        ${av.periodos.length ? `<div style="font-size:12.5px;margin-top:4px;">Total: <strong style="color:#b9a9ff;">${totFerias}</strong> dias de férias usados → <strong style="color:#3ddc84;">${totFolga}</strong> dias totais de folga ${av.ok ? "· ✅ simulação válida" : "· ❌ há regras violadas"}</div>` : ""}`;
    },

    _htmlCalendario(st, cal, hoje, av) {
      const c = this._css;
      const ui = this._ui;
      const cores = this._cores;
      const ferias = new Map();
      const folga = new Set();
      (av?.periodos || []).forEach((p) => {
        for (let d = p.ini; FData.diff(d, p.fim) >= 0; d = FData.add(d, 1)) ferias.set(FData.key(d), p);
        for (let d = p.metric.primeiroDiaFolga; FData.diff(d, p.metric.retornoEfetivo) > 0; d = FData.add(d, 1)) folga.add(FData.key(d));
      });
      const novoIni = ui.novoInicio ? FData.parse(ui.novoInicio) : null;
      const novoFim = novoIni ? FData.add(novoIni, Math.max(1, ui.novoDias) - 1) : null;

      // Marcos de prazo de cada aquisitivo (linha do tempo)
      const marcos = new Map();
      const marcar = (d, cor, nome) => {
        const k = FData.key(d);
        if (!marcos.has(k)) marcos.set(k, []);
        marcos.get(k).push({ cor, nome });
      };
      (av?.buckets || []).forEach((b) => {
        const aq = `aquisitivo ${FData.fmt(b.inicio).slice(-4)}/${FData.fmt(b.vencimento).slice(-4)}`;
        marcar(FData.add(b.vencimento, 1), this._marcos.liberado, `Gozo liberado (${aq})`);
        marcar(FData.add(b.limite, -FeriasRegras.JANELA_SEM_FRACIONAR), this._marcos.janela60, `Início da janela sem fracionamento – 60 dias (${aq})`);
        marcar(b.prazoCompulsorio, this._marcos.compulsorio, `Prazo do agendamento compulsório (${aq})`);
        marcar(b.limite, this._marcos.limite, `Limite de gozo (${aq})`);
      });

      const meses = [];
      for (let m = 0; m < 12; m++) {
        const prim = new Date(ui.ano, m, 1);
        const nDias = new Date(ui.ano, m + 1, 0).getDate();
        let cells = "";
        for (let i = 0; i < prim.getDay(); i++) cells += "<span></span>";
        for (let dd = 1; dd <= nDias; dd++) {
          const d = new Date(ui.ano, m, dd);
          const k = FData.key(d);
          const inf = cal.info(d);
          let bg = "transparent";
          let title = `${FData.dow(d)} ${FData.fmt(d)}`;
          if (inf.fds) bg = cores.fds;
          if (inf.feriado) {
            bg = inf.feriado.tipo === "facultativo" ? cores.facultativo : cores.feriado;
            title += ` · ${inf.feriado.nome}${inf.feriado.tipo === "facultativo" ? " (facultativo)" : ""}`;
          }
          if (folga.has(k)) bg = cores.folga;
          if (ferias.has(k)) {
            bg = cores.ferias;
            title += " · férias simuladas";
          }
          if (novoIni && FData.diff(novoIni, d) >= 0 && FData.diff(d, novoFim) >= 0) bg = cores.novo;
          const motivos = FeriasRegras.motivosInicio(d, cal, hoje);
          const valido = !motivos.length;
          if (!valido && FData.diff(hoje, d) >= 0) title += ` · não pode iniciar: ${motivos.join("; ")}`;
          const ehHoje = FData.diff(hoje, d) === 0;
          const borda = valido ? "1px solid #8b5cf6" : ehHoje ? "1px solid #fff" : "1px solid transparent";
          const mk = marcos.get(k);
          if (mk) title += mk.map((x) => ` · 📌 ${x.nome}`).join("");
          const sublinhado = mk ? `box-shadow:inset 0 -3px 0 ${mk[0].cor};font-weight:700;` : "";
          cells += `<span ${valido ? `data-dia="${k}"` : ""} title="${escHtml(title)}" style="display:flex;align-items:center;justify-content:center;height:21px;border-radius:4px;font-size:11px;background:${bg};border:${borda};${sublinhado}${valido ? "cursor:pointer;" : "opacity:.85;"}">${dd}</span>`;
        }
        meses.push(`
          <div style="${c.card}padding:7px;">
            <div style="font-weight:600;font-size:12px;margin-bottom:4px;text-align:center;">${DataHelper.MESES[m]}</div>
            <div style="display:grid;grid-template-columns:repeat(7,1fr);gap:2px;">
              ${["D", "S", "T", "Q", "Q", "S", "S"].map((x) => `<span style="text-align:center;font-size:10px;color:#555880;">${x}</span>`).join("")}
              ${cells}
            </div>
          </div>`);
      }

      const leg = [
        [cores.fds, "Fim de semana"],
        [cores.feriado, "Feriado"],
        [cores.facultativo, "Facultativo (folga)"],
        [cores.ferias, "Férias simuladas"],
        [cores.folga, "Folga emendada"],
        [cores.novo, "Novo período"],
      ]
        .map(([cor, t]) => `<span style="display:inline-flex;align-items:center;gap:4px;"><span style="width:11px;height:11px;border-radius:3px;background:${cor};display:inline-block;"></span>${t}</span>`)
        .join("")
        + `<span style="display:inline-flex;align-items:center;gap:4px;"><span style="width:9px;height:9px;border-radius:3px;border:1px solid #8b5cf6;display:inline-block;"></span>Início permitido</span>`
        + (av
          ? [
              [this._marcos.liberado, "Gozo liberado"],
              [this._marcos.janela60, "Janela de 60 dias"],
              [this._marcos.compulsorio, "Prazo compulsório"],
              [this._marcos.limite, "Limite de gozo"],
            ]
              .map(([cor, t]) => `<span style="display:inline-flex;align-items:center;gap:4px;"><span style="width:11px;height:3px;background:${cor};display:inline-block;"></span>${t}</span>`)
              .join("")
          : "");

      const novoBar = novoIni
        ? `<div style="${c.card}margin-bottom:8px;border:1px solid #6d28d9;">
             <div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap;">
               <span>Novo período: <strong>${FData.dow(novoIni)} ${FData.fmt(novoIni)}</strong> → ${FData.dow(novoFim)} ${FData.fmt(novoFim)}</span>
               <label style="font-size:12px;display:flex;gap:5px;align-items:center;">Dias
                 <input data-campo-ui="novoDias" type="number" min="5" max="30" value="${ui.novoDias}" style="${c.input}width:60px;">
               </label>
               <span style="color:#3ddc84;">${FeriasRegras.folga(novoIni, novoFim, cal).total} dias de folga</span>
               ${FeriasRegras.htmlSolicitacao(novoIni, hoje)}
               <button data-act="add-novo" style="${c.btn}">＋ Adicionar</button>
               <button data-act="cancel-novo" style="${c.btn2}">Cancelar</button>
             </div>
             ${this._htmlDuracoes(st, cal, hoje, novoIni, av)}
           </div>`
        : "";

      return `
        <div style="${c.sec};display:flex;justify-content:space-between;align-items:center;">
          <span>Calendário</span>
          <span style="display:flex;gap:6px;align-items:center;text-transform:none;letter-spacing:0;">
            <button data-act="ano-" style="${c.btn2}">◀</button>
            <strong style="font-size:14px;color:#dde;">${ui.ano}</strong>
            <button data-act="ano+" style="${c.btn2}">▶</button>
          </span>
        </div>
        ${novoBar}
        <div style="display:flex;gap:12px;flex-wrap:wrap;font-size:11px;color:#9aa0c0;margin-bottom:8px;">${leg}</div>
        <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(205px,1fr));gap:8px;">${meses.join("")}</div>`;
    },

    _htmlSugestoes(st, cal, hoje, av) {
      const c = this._css;
      const ui = this._ui;
      const filtros = {
        mes: ui.filtroMes === "" ? null : Number(ui.filtroMes),
        dur: ui.filtroDur === "" ? null : Number(ui.filtroDur),
      };
      const lista = FeriasRegras.sugerir(st, cal, hoje, filtros);
      const linhas = lista.length
        ? lista
            .map(
              (j, i) => `
              <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;padding:5px 8px;border-radius:7px;background:rgba(255,255,255,.04);margin-bottom:3px;">
                <span>${i + 1}. <strong>${FData.dow(j.ini)} ${FData.fmt(j.ini)}</strong> → ${FData.fmt(j.fim)}
                  · <strong style="color:#b9a9ff;">${j.dias}</strong> férias → <strong style="color:#3ddc84;">${j.total}</strong> folga
                  (${FData.fmtCurto(j.primeiroDiaFolga)}–${FData.fmtCurto(FData.add(j.retornoEfetivo, -1))})
                  · ${j.eficiencia.toFixed(2)}x
                  <br><small>${FeriasRegras.htmlSolicitacao(j.ini, hoje)}</small></span>
                <button data-sug="${FData.key(j.ini)}|${j.dias}|${j.k}" style="${c.btn2}">＋ Adicionar</button>
              </div>`,
            )
            .join("")
        : `<p style="color:#555880;font-size:12px;margin:4px 0;">Nenhuma janela válida com esses filtros (verifique saldo, períodos restantes e prazos).</p>`;

      const plano = ui.plano;
      let planoHtml = "";
      if (plano) {
        planoHtml = plano.itens.length
          ? `<div style="${c.card}margin-top:8px;border:1px solid #3b2d82;">
               <div style="margin-bottom:5px;">Plano ótimo: <strong style="color:#b9a9ff;">${plano.diasFerias}</strong> dias de férias → <strong style="color:#3ddc84;">${plano.totalFolga}</strong> dias de folga</div>
               ${plano.itens.map((j) => `<div>• ${FData.dow(j.ini)} ${FData.fmt(j.ini)} → ${FData.fmt(j.fim)} · ${j.dias} dias → ${j.total} de folga · ${FeriasRegras.htmlSolicitacao(j.ini, hoje)}</div>`).join("")}
               <button data-act="aplicar-plano" style="${c.btn}margin-top:6px;">Aplicar plano</button>
             </div>`
          : `<p style="color:#ffb347;font-size:12px;">Não foi possível montar um plano válido com o saldo restante.</p>`;
        // Dias que nenhuma combinação válida consegue encaixar (ex.: prazo já curto demais)
        planoHtml += (plano.naoAlocados || [])
          .map(
            (n) =>
              `<div style="color:#ff6b6b;font-size:12px;margin-top:4px;">⚠️ ${n.dias} dia(s) do aquisitivo ${FData.fmt(n.inicio)} – ${FData.fmt(n.vencimento)} não cabem nas regras (prazo, antecedência ou número de períodos).</div>`,
          )
          .join("");
      }

      const mesOpts = DataHelper.MESES.map((m, i) => `<option value="${i}" ${ui.filtroMes === String(i) ? "selected" : ""}>${m}</option>`).join("");
      const durOpts = Array.from({ length: 26 }, (_, i) => i + 5)
        .map((d) => `<option value="${d}" ${ui.filtroDur === String(d) ? "selected" : ""}>${d} dias</option>`)
        .join("");
      return `
        <div style="${c.sec}">Sugestões (melhor eficiência: dias de folga ÷ dias de férias)</div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:flex-end;margin-bottom:6px;">
          <label style="${c.lbl}">Mês de início
            <select data-campo-ui="filtroMes" style="${c.input}"><option value="">Todos</option>${mesOpts}</select>
          </label>
          <label style="${c.lbl}">Duração
            <select data-campo-ui="filtroDur" style="${c.input}"><option value="">Todas</option>${durOpts}</select>
          </label>
          <button data-act="plano" style="${c.btn}">✨ Plano ótimo do saldo</button>
        </div>
        ${planoHtml}
        <div style="margin-top:6px;">${linhas}</div>`;
    },

    _htmlFeriados(st) {
      const c = this._css;
      const ui = this._ui;
      const seta = ui.feriadosAberto ? "▼" : "▶";
      if (!ui.feriadosAberto)
        return `<div style="${c.sec}cursor:pointer;" data-act="toggle-feriados">${seta} Feriados (São Paulo capital) e dias personalizados</div>`;
      const desat = new Set(st.cal.desativados || []);
      const padroes = FeriasCalendario.padroes(ui.ano)
        .map((f) => {
          const ativo =
            f.tipo === "feriado" ? !desat.has(f.id) : (st.cal.facultativos?.[f.id] ?? f.padraoLigado);
          return `
            <label style="display:flex;gap:6px;align-items:center;font-size:12px;cursor:pointer;padding:2px 0;">
              <input type="checkbox" data-feriado="${f.id}" data-tipo="${f.tipo}" ${ativo ? "checked" : ""}>
              <span style="width:88px;color:#9aa0c0;">${FData.dow(f.data)} ${FData.fmt(f.data)}</span>
              ${escHtml(f.nome)} ${f.tipo === "facultativo" ? '<em style="color:#ffb347;">(facultativo — folga, não bloqueia início)</em>' : ""}
            </label>`;
        })
        .join("");
      const custom = (st.cal.custom || [])
        .map(
          (x) => `
          <div style="display:flex;justify-content:space-between;align-items:center;font-size:12px;padding:2px 0;">
            <span>${x.recorrente ? `Todo ano ${escHtml(String(x.data).split("-").reverse().join("/"))}` : FData.fmt(FData.parse(x.data))} — ${escHtml(x.nome)}</span>
            <button data-rem-custom="${escHtml(x.id)}" style="${c.btn2}">🗑</button>
          </div>`,
        )
        .join("");
      return `
        <div style="${c.sec}cursor:pointer;" data-act="toggle-feriados">${seta} Feriados (São Paulo capital) e dias personalizados</div>
        <div style="display:flex;gap:14px;flex-wrap:wrap;">
          <div style="${c.card}flex:1;min-width:300px;">
            <div style="font-size:12px;color:#7880aa;margin-bottom:4px;">Padrão ${ui.ano} — desmarque para desconsiderar</div>
            ${padroes}
          </div>
          <div style="${c.card}flex:1;min-width:300px;">
            <div style="font-size:12px;color:#7880aa;margin-bottom:6px;">Dias personalizados (contam como feriado)</div>
            <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:flex-end;margin-bottom:8px;">
              <input id="ahg-fer-cdata" type="date" value="${escHtml(ui.customForm?.data || "")}" style="${c.input}">
              <input id="ahg-fer-cnome" type="text" placeholder="Nome" value="${escHtml(ui.customForm?.nome || "")}" style="${c.input}width:140px;">
              <label style="font-size:12px;display:flex;gap:4px;align-items:center;"><input id="ahg-fer-crec" type="checkbox" ${ui.customForm?.rec ? "checked" : ""}> Todo ano</label>
              <button data-act="add-custom" style="${c.btn}">＋</button>
            </div>
            ${custom || '<div style="color:#555880;font-size:12px;">Nenhum dia personalizado.</div>'}
          </div>
        </div>`;
    },

    _bind(box) {
      box.addEventListener("click", (e) => {
        const t = e.target.closest("[data-act],[data-dia],[data-rem],[data-sug],[data-rem-custom],[data-dur]");
        if (!t) return;
        const ui = this._ui;
        const st = this._st();
        const act = t.dataset.act;

        if (t.dataset.dur) {
          ui.novoDias = Number(t.dataset.dur);
          return this._desenhar();
        }

        if (t.dataset.dia) {
          ui.novoInicio = t.dataset.dia;
          return this._desenhar();
        }
        if (t.dataset.rem !== undefined) {
          st.periodos.splice(Number(t.dataset.rem), 1);
          return this._salvar(st);
        }
        if (t.dataset.sug) {
          const [inicio, dias, k] = t.dataset.sug.split("|");
          st.periodos.push({ inicio, dias: Number(dias), aq: Number(k) });
          return this._salvar(st);
        }
        if (t.dataset.remCustom) {
          st.cal.custom = (st.cal.custom || []).filter((x) => x.id !== t.dataset.remCustom);
          return this._salvar(st);
        }
        switch (act) {
          case "fechar":
            return this.fechar();
          case "limpar":
            st.periodos = [];
            ui.novoInicio = null;
            ui.msg = { ok: true, txt: "Simulação limpa." };
            return this._salvar(st);
          case "ano-":
            ui.ano--;
            return this._desenhar();
          case "ano+":
            ui.ano++;
            return this._desenhar();
          case "cancel-novo":
            ui.novoInicio = null;
            return this._desenhar();
          case "add-novo":
            if (ui.novoInicio) {
              const novo = { inicio: ui.novoInicio, dias: Math.max(5, Math.min(30, ui.novoDias)) };
              st.periodos.push(novo);
              // fixa o aquisitivo resolvido agora, para não "migrar" ao editar outros períodos
              try {
                const av = FeriasRegras.avaliar(st, FeriasCalendario.criar(st.cal), FData.hoje());
                const p = av.periodos.find((x) => x.idx === st.periodos.length - 1);
                if (p?.bucket) novo.aq = p.bucket.k;
              } catch {
                /* sem admissão: fica em FIFO */
              }
              ui.novoInicio = null;
              return this._salvar(st);
            }
            return;
          case "plano": {
            const cal = FeriasCalendario.criar(st.cal);
            ui.plano = FeriasRegras.planoOtimo(st, cal, FData.hoje());
            return this._desenhar();
          }
          case "aplicar-plano":
            if (ui.plano) {
              ui.plano.itens.forEach((j) => st.periodos.push({ inicio: FData.key(j.ini), dias: j.dias, aq: j.k }));
              ui.msg = { ok: true, txt: "Plano aplicado à simulação." };
              return this._salvar(st);
            }
            return;
          case "toggle-feriados":
            ui.feriadosAberto = !ui.feriadosAberto;
            return this._desenhar();
          case "add-custom": {
            const data = box.querySelector("#ahg-fer-cdata").value;
            const nome = box.querySelector("#ahg-fer-cnome").value.trim();
            const rec = box.querySelector("#ahg-fer-crec").checked;
            if (!FData.parse(data)) {
              ui.msg = { ok: false, txt: "Informe uma data válida." };
              return this._desenhar();
            }
            st.cal.custom = st.cal.custom || [];
            st.cal.custom.push({
              id: `c${Date.now().toString(36)}`,
              nome: nome || "Feriado personalizado",
              data: rec ? data.slice(5) : data,
              recorrente: rec,
            });
            ui.customForm = null;
            box.querySelector("#ahg-fer-cdata").value = "";
            box.querySelector("#ahg-fer-cnome").value = "";
            return this._salvar(st);
          }
        }
      });

      box.addEventListener("change", (e) => {
        const t = e.target;
        const ui = this._ui;
        const st = this._st();
        if (t.dataset.campo) {
          const campo = t.dataset.campo;
          if (t.type === "checkbox") st[campo] = t.checked;
          else if (campo === "aqBase") st.aqBase = t.value === "" ? null : Number(t.value);
          else if (campo === "admissao") {
            // O input date dispara "change" a cada dígito do ano (0002, 0020, 0202…).
            // Re-renderizar nesse meio-tempo recria o campo e interrompe a digitação,
            // então só salva quando o ano estiver completo e plausível.
            const ano = Number((t.value || "").slice(0, 4));
            if (t.value && (ano < 1950 || ano > 2100)) return;
            st.admissao = t.value;
            st.aqBase = null;
          } else st[campo] = Number(t.value);
          return this._salvar(st);
        }
        if (t.dataset.campoUi) {
          const campo = t.dataset.campoUi;
          ui[campo] = campo === "novoDias" ? Math.max(5, Math.min(30, Number(t.value) || 5)) : t.value;
          return this._desenhar();
        }
        if (t.dataset.dias !== undefined) {
          const p = st.periodos[Number(t.dataset.dias)];
          if (p) p.dias = Math.max(1, Math.min(30, Number(t.value) || 1));
          return this._salvar(st);
        }
        if (t.dataset.conf !== undefined) {
          const p = st.periodos[Number(t.dataset.conf)];
          if (p) p.confirmado = t.checked;
          DiaTrabalho._cache = null;
          FeriasStore.save(st);
          render(); // atualiza a linha de férias no painel
          return this._desenhar();
        }
        if (t.dataset.aq !== undefined) {
          const p = st.periodos[Number(t.dataset.aq)];
          if (p) {
            if (t.value === "") delete p.aq;
            else p.aq = Number(t.value);
          }
          return this._salvar(st);
        }
        if (t.dataset.agendada) {
          const k = t.dataset.agendada;
          const set = new Set(st.agendadas || []);
          if (t.checked) set.add(k);
          else set.delete(k);
          st.agendadas = [...set];
          return this._salvar(st);
        }
        if (t.dataset.feriado) {
          const id = t.dataset.feriado;
          if (t.dataset.tipo === "feriado") {
            const set = new Set(st.cal.desativados || []);
            if (t.checked) set.delete(id);
            else set.add(id);
            st.cal.desativados = [...set];
          } else {
            st.cal.facultativos = { ...(st.cal.facultativos || {}), [id]: t.checked };
          }
          return this._salvar(st);
        }
      });
    },
  };

  /* =========================================================
       ConfigModal — ⚙️ Configurações editáveis pelo painel
    ========================================================= */

  const ConfigModal = {
    abrir(msg = null) {
      document.getElementById("ahg-config-modal")?.remove();
      const overlay = document.createElement("div");
      overlay.id = "ahg-config-modal";
      overlay.style.cssText =
        "position:fixed;inset:0;background:rgba(0,0,0,.7);z-index:999999;display:flex;align-items:center;justify-content:center;";
      const box = document.createElement("div");
      box.style.cssText =
        "width:min(480px,95vw);max-height:90vh;overflow-y:auto;background:#111827;border-radius:14px;padding:20px;color:#dde;font-family:Segoe UI,sans-serif;font-size:13px;";
      overlay.appendChild(box);
      document.body.appendChild(overlay);
      let downNoFundo = false;
      overlay.onmousedown = (e) => (downNoFundo = e.target === overlay);
      overlay.onclick = (e) => {
        if (e.target === overlay && downNoFundo) overlay.remove();
      };

      const inputCss =
        "background:#0f0f1e;color:#dde;border:1px solid #252545;border-radius:6px;padding:6px 8px;font-size:13px;color-scheme:dark;width:100%;box-sizing:border-box;";
      const btnCss =
        "background:#3b2d82;color:#fff;border:none;border-radius:6px;padding:7px 12px;cursor:pointer;font-size:13px;";
      const fmt = (v) => (Array.isArray(v) ? v.join(", ") : v ?? "");

      const campos = ConfigUsuario.CAMPOS.map((c) => {
        const atual = ConfigUsuario._get(c.path);
        if (c.tipo === "bool")
          return `
          <label style="display:flex;gap:7px;align-items:flex-start;font-size:12.5px;margin:4px 0 10px;cursor:pointer;">
            <input data-cfg="${c.k}" type="checkbox" ${atual ? "checked" : ""} style="margin-top:2px;">
            <span>${escHtml(c.rotulo)}${c.ajuda ? `<small style="display:block;color:#7880aa;margin-top:2px;">${escHtml(c.ajuda)}</small>` : ""}</span>
          </label>`;
        const type = c.tipo === "hora" ? "time" : c.tipo === "num" ? "number" : "text";
        const extra = c.tipo === "num" ? `min="${c.min}" max="${c.max}"` : "";
        const ph = c.tipo === "lista" ? 'placeholder="ex.: 15, 5, 0"' : "";
        return `
          <label style="display:flex;flex-direction:column;gap:3px;font-size:11.5px;color:#7880aa;margin-bottom:9px;">
            ${escHtml(c.rotulo)}
            <input data-cfg="${c.k}" type="${type}" ${extra} ${ph} value="${escHtml(fmt(atual))}" style="${inputCss}">
          </label>`;
      }).join("");

      box.innerHTML = `
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px;">
          <h2 style="margin:0;font-size:17px;">⚙️ Configurações</h2>
          <button data-cfg-act="fechar" style="${btnCss}background:#2a2a45;">Fechar</button>
        </div>
        <p style="color:#7880aa;font-size:11.5px;margin:0 0 12px;">Salvas no Tampermonkey; valem para todas as abas e sobrevivem a atualizações do script.</p>
        ${campos}
        ${msg ? `<div style="font-size:12px;margin:4px 0 10px;color:${msg.ok ? "#3ddc84" : "#ff6b6b"};">${escHtml(msg.txt)}</div>` : ""}
        <div style="display:flex;gap:8px;justify-content:flex-end;">
          <button data-cfg-act="padrao" style="${btnCss}background:#2a2a45;">Restaurar padrão</button>
          <button data-cfg-act="salvar" style="${btnCss}">Salvar</button>
        </div>`;

      box.addEventListener("click", (e) => {
        const act = e.target.closest("[data-cfg-act]")?.dataset.cfgAct;
        if (!act) return;
        if (act === "fechar") return overlay.remove();
        if (act === "padrao") {
          ConfigUsuario.salvar({ ...ConfigUsuario.PADRAO });
          this._aposSalvar();
          return this.abrir({ ok: true, txt: "Padrões restaurados." });
        }
        if (act === "salvar") {
          const valores = {};
          const invalidos = [];
          ConfigUsuario.CAMPOS.forEach((c) => {
            const el = box.querySelector(`[data-cfg="${c.k}"]`);
            const bruto = c.tipo === "bool" ? el.checked : el.value;
            const v = ConfigUsuario.normalizar(c, bruto);
            if (v === null) invalidos.push(c.rotulo);
            else valores[c.k] = v;
          });
          if (invalidos.length)
            return this.abrir({ ok: false, txt: `Valor inválido: ${invalidos.join("; ")}` });
          ConfigUsuario.salvar(valores);
          this._aposSalvar();
          return this.abrir({ ok: true, txt: "Configurações salvas." });
        }
      });
    },

    // Reagenda os lembretes do dia com os novos horários e redesenha o painel
    _aposSalvar() {
      try {
        const hoje = todayDateStr();
        const data = NotifScheduler.load();
        data.schedules = data.schedules.filter(
          (s) => !(s.workdayDate === hoje && !s.fired && /REMINDER|EXPECTED_EXIT/.test(s.type)),
        );
        NotifScheduler.save(data);
        try {
          localStorage.removeItem(PREWARN_KEY);
        } catch {
          /* silent */
        }
        render();
      } catch (e) {
        console.warn("[AHGORA PANEL] reaplicar configurações falhou:", e);
      }
    },
  };

  /* =========================================================
       Notificações
       Usa GM_notification (via extensão Tampermonkey) quando disponível —
       funciona mesmo com a aba em segundo plano ou minimizada.
       Fallback para Notification API nativa do browser.
       Nenhuma das duas funciona com o browser completamente fechado.
    ========================================================= */

  async function pedirNotif() {
    // GM_notification não precisa de permissão explícita do usuário,
    // mas a Notification API precisa. Pedimos para cobrir o fallback.
    if ("Notification" in window && Notification.permission === "default") {
      await Notification.requestPermission().catch(() => {});
    }
  }

  function notif(
    id,
    title,
    body,
    urgente = false,
    ttlMs = 60 * 1000,
    opts = {},
  ) {
    const agora = Date.now();
    const ultima = STATE.notificationsFired.get(id);
    if (ultima && agora - ultima < ttlMs) return;
    STATE.notificationsFired.set(id, agora);

    const acaoFerias = opts.acao === "ferias";
    const url = acaoFerias ? null : DOM.getBatidaUrl();
    const bodyFull = acaoFerias
      ? `${body}\nClique para abrir o simulador de férias.`
      : url
        ? `${body}\nClique para registrar o ponto.`
        : body;
    const onClick = acaoFerias
      ? () => {
          window.focus();
          FeriasModal.abrir();
        }
      : url
        ? () => window.open(url, "_blank", "noopener")
        : undefined;

    // 1- GM_notification direto (funciona em qualquer frame e com a aba em segundo plano)
    if (typeof GM_notification === "function") {
      const det = {
        title,
        text: bodyFull,
        timeout: opts.timeout ?? (urgente ? 0 : 8000),
        onclick: onClick,
      };
      if (opts.tag) det.tag = opts.tag; // mesma tag substitui a anterior
      if (opts.silent) det.silent = true;
      if (opts.onDone) det.ondone = opts.onDone;
      GM_notification(det);
      return;
    }

    // 2- Sem GM_notification dentro do iframe: delega para a janela do topo
    if (window.top !== window) {
      try {
        window.top.postMessage(
          { type: "AHG_NOTIF", id, title, body, urgente, ttlMs, acao: opts.acao },
          "*",
        );
      } catch (e) {
        console.warn("[AHGORA PANEL] postMessage falhou:", e);
      }
      return;
    }

    // 3- Fallback: Notification API nativa
    if (!("Notification" in window) || Notification.permission !== "granted")
      return;
    try {
      const n = new Notification(title, {
        body: bodyFull,
        requireInteraction: urgente,
        silent: !!opts.silent,
        tag: opts.tag || `${id}-${agora}`,
      });
      if (onClick)
        n.onclick = () => {
          onClick();
          n.close();
        };
    } catch (e) {
      console.error("[AHGORA PANEL] Notification falhou:", e);
    }
  }

  // Registro persistente dos avisos "faltam X min" já emitidos hoje
  const PREWARN_KEY = "ahg_prewarn_fired";
  function prewarnLoad() {
    const hoje = todayDateStr();
    try {
      const o = JSON.parse(localStorage.getItem(PREWARN_KEY) || "null");
      if (o && o.date === hoje && Array.isArray(o.keys)) return o;
    } catch {
      /* silent */
    }
    return { date: hoje, keys: [] };
  }

  function checarNotifs(ctx) {
    const { jornadaHoje } = ctx;
    const saidas = jornadaHoje.saidas;
    const now = Hora.nowMin();
    const frozen = ctx.frozen || false;
    const todayStr = todayDateStr();

    // Agendamento persistente (cancela tudo se frozen). Os avisos de "atingido"
    // (6h/8h/10h/ideal) são disparados pelo NotifScheduler.tick().
    NotifScheduler.updateFromContext(ctx, todayStr);
    if (frozen) return;

    const reg = prewarnLoad();
    let dirty = false;

    const chk = (h, id, tit, msg, urgente) => {
      if (h === null || h === undefined) return;
      const faltam = h - now;
      if (faltam <= 0) return;

      // Offsets já ultrapassados (ex.: faltam 3 → 10, 5 e 4 já "passaram")
      const cruzados = (CONFIG.NOTIFICACOES[id] ?? []).filter(
        (min) => faltam <= min,
      );
      const keyOf = (min) => `${id}-${min}-${h}`;
      const pendentes = cruzados.filter(
        (min) => !reg.keys.includes(keyOf(min)),
      );
      if (!pendentes.length) return;

      // Marca todos como emitidos e dispara UMA notificação com o tempo real restante
      cruzados.forEach((min) => {
        if (!reg.keys.includes(keyOf(min))) reg.keys.push(keyOf(min));
      });
      dirty = true;

      notif(
        `prewarn-${id}-${h}-${Math.min(...pendentes)}`,
        `⏰ ${tit}`,
        `${msg}\nFaltam ${faltam} minuto${faltam > 1 ? "s" : ""}.`,
        urgente,
        0,
      );
    };

    chk(
      saidas.h6,
      "h6",
      "Limite de turno (6h)",
      "O turno está chegando ao limite de 6h. Registre a saída.",
      true,
    );
    chk(saidas.h8, "h8", "Meta diária", "Você completou as 8h.", false);
    chk(saidas.h10, "h10", "Limite diário", "⚠ Limite diário atingido.", true);
    if (saidas.saidaIdeal !== null && saidas.saidaIdeal !== saidas.h8) {
      chk(
        saidas.saidaIdeal,
        "ideal",
        "Saída ideal",
        "Saldo semanal compensado.",
        false,
      );
    }

    if (dirty) {
      try {
        localStorage.setItem(PREWARN_KEY, JSON.stringify(reg));
      } catch {
        /* silent */
      }
    }
  }

  /* =========================================================
       CSS
    ========================================================= */

  function injectCSS() {
    if (document.getElementById("ahg-css-v6")) return;
    const style = document.createElement("style");
    style.id = "ahg-css-v6";
    style.textContent = `
        #ahg-fab{
            position:fixed;bottom:20px;right:20px;left:auto;z-index:99999;
            width:48px;height:48px;border-radius:50%;
            background:linear-gradient(135deg,#3b2d82,#1e1b4b);
            border:2px solid #4a3faf;display:flex;align-items:center;
            justify-content:center;font-size:22px;cursor:pointer;color:white;
        }
        #ahg-panel{
            position:fixed;bottom:20px;right:20px;left:auto;z-index:99999;
            background:#0f0f1e;border:1px solid #252545;border-radius:14px;
            min-width:260px;max-width:295px;font-family:'Segoe UI',sans-serif;
            color:#dde;box-shadow:0 8px 40px rgba(0,0,0,.7);
            max-height:calc(100vh - 40px);overflow:hidden;display:flex;flex-direction:column;
        }
        .a-tit{
            background:linear-gradient(135deg,#3b2d82,#1e1b4b);color:#b9a9ff;
            font-weight:700;font-size:11px;letter-spacing:1.4px;text-transform:uppercase;
            padding:10px 14px 8px;border-radius:14px 14px 0 0;
            display:flex;align-items:center;gap:6px;cursor:grab;
        }
        .a-x{margin-left:auto;cursor:pointer;opacity:.6;font-size:18px;}
        .a-body{
            padding:10px 12px 12px;display:flex;flex-direction:column;gap:5px;
            overflow-y:auto;overflow-x:hidden;flex:1;
        }
        .a-row{
            display:flex;justify-content:space-between;align-items:center;
            padding:5px 8px;border-radius:7px;
            background:rgba(255,255,255,.04);border-left:3px solid transparent;
        }
        .a-row.ok    {background:rgba(61,220,132,.1); border-color:#3ddc84;}
        .a-row.warn  {background:rgba(255,165,0,.12); border-color:orange;}
        .a-row.danger{background:rgba(255,60,60,.14); border-color:#ff4444;}
        .a-row.infos {background:rgba(100,100,255,.1);border-color:#7878ff;}
        .a-lbl{color:#7880aa;font-size:11.5px;}
        .a-val{font-weight:700;font-size:14px;text-align:right;}
        .a-val.pos  {color:#3ddc84;}
        .a-val.neg  {color:#ff6b6b;}
        .a-val.warn {color:orange;}
        .a-val.neu  {color:#b9a9ff;}
        .a-val small{font-size:11px;font-weight:800;color:#555880;display:block;}
        .a-div{border:none;border-top:1px solid rgba(255,255,255,.07);margin:3px 0;}
        .a-sec{
            font-size:10px;letter-spacing:1px;text-transform:uppercase;
            color:#444466;padding:3px 0 1px;font-weight:700;
        }
        .a-foot{
            font-size:10px;font-weight:800;color:#333355;
            text-align:right;padding:2px 14px 8px;
        }
        .a-row.clickable{cursor:pointer;transition:.15s;}
        .a-row.clickable:hover{transform:translateX(2px);background:rgba(255,255,255,.08);}
        .a-body::-webkit-scrollbar,#ahg-details *::-webkit-scrollbar{width:8px;height:8px;}
        .a-body::-webkit-scrollbar-thumb,#ahg-details *::-webkit-scrollbar-thumb{background:#444466;border-radius:10px;}
        .a-body::-webkit-scrollbar-track,#ahg-details *::-webkit-scrollbar-track{background:transparent;}
        .v-calendar-weekly__day{position:relative;}
        .ahg-total-dia{
            position:absolute;bottom:2px;right:4px;
            font-size:14px;font-weight:700;color:#78788f;
            padding:1px 4px;border-radius:6px;pointer-events:none;
        }
        .ahg-total-dia--aberto{
            color:#b9a9ff;
            opacity:0.75;
        }
        .ahg-total-dia--aberto::after{
            content:'…';
            font-size:10px;
            margin-left:1px;
            opacity:0.8;
        }
        .a-status-detalhe{
            display:flex;flex-direction:column;gap:3px;
            margin:2px 0 3px;padding:6px 8px;
            background:rgba(100,100,255,.06);
            border-left:3px solid #7878ff;
            border-radius:0 7px 7px 0;
        }
        .a-status-detalhe-linha{
            display:grid;
            grid-template-columns:80px 1fr auto;
            align-items:center;gap:4px;
            font-size:11.5px;color:#9090bb;
        }
        .a-status-detalhe-linha--intervalo{
            opacity:0.6;font-style:italic;
        }
                .a-status-detalhe-linha--aberto{
            color:#c9bcff;opacity:1;font-style:normal;font-weight:600;
        }
        .a-status-tag{
            display:block;font-size:9.5px;font-weight:700;letter-spacing:.4px;
            text-transform:uppercase;color:#7878ff;margin-top:1px;
        }
        .ahg-manual-badge{
            position:absolute;bottom:2px;left:4px;
            font-size:10px;font-weight:700;color:#ffb347;
            padding:1px 4px;border-radius:6px;pointer-events:none;
        }
        `;
    document.head.appendChild(style);
  }

  /* =========================================================
       Estrutura do painel (FAB + painel drag)
    ========================================================= */

  function criarEstrutura() {
    if (document.getElementById("ahg-panel")) return;

    const fab = document.createElement("div");
    fab.id = "ahg-fab";
    fab.innerHTML = "⏱";
    fab.onclick = () => {
      document.getElementById("ahg-panel").style.display = "";
      fab.style.display = "none";
      STATE.panelMinimized = false;
      PainelUI.salvar({ minimizado: false });
    };
    document.body.appendChild(fab);

    const panel = document.createElement("div");
    panel.id = "ahg-panel";
    panel.style.display = "none";
    panel.innerHTML = `<div class="a-tit">⏱ Carregando...</div>`;
    document.body.appendChild(panel);

    // Restaura estado e posição da última vez
    const ui = PainelUI.carregar();
    if (ui.minimizado === false) {
      panel.style.display = "";
      fab.style.display = "none";
      STATE.panelMinimized = false;
    } else {
      STATE.panelMinimized = true;
    }
    if (typeof ui.left === "number" && typeof ui.top === "number") {
      const left = Math.max(0, Math.min(ui.left, window.innerWidth - 120));
      const top = Math.max(0, Math.min(ui.top, window.innerHeight - 80));
      panel.style.left = `${left}px`;
      panel.style.top = `${top}px`;
      panel.style.right = "auto";
      panel.style.bottom = "auto";
    }

    panel.addEventListener("mousedown", (e) => {
      if (!e.target.closest(".a-tit")) return;
      STATE.dragging = true;
      const r = panel.getBoundingClientRect();
      STATE.dragOX = e.clientX - r.left;
      STATE.dragOY = e.clientY - r.top;
    });

    document.addEventListener("mousemove", (e) => {
      if (!STATE.dragging) return;
      panel.style.left = `${e.clientX - STATE.dragOX}px`;
      panel.style.top = `${e.clientY - STATE.dragOY}px`;
      panel.style.bottom = "auto";
    });

    document.addEventListener("mouseup", () => {
      if (STATE.dragging) {
        const r = panel.getBoundingClientRect();
        PainelUI.salvar({ left: Math.round(r.left), top: Math.round(r.top) });
      }
      STATE.dragging = false;
    });
  }

  // Estado visual do painel (minimizado + posição), por navegador
  const PainelUI = {
    KEY: "ahg_painel_ui",
    carregar() {
      try {
        return JSON.parse(localStorage.getItem(this.KEY) || "{}") || {};
      } catch {
        return {};
      }
    },
    salvar(parcial) {
      try {
        localStorage.setItem(this.KEY, JSON.stringify({ ...this.carregar(), ...parcial }));
      } catch {
        /* silent */
      }
    },
  };

  /* =========================================================
       render — monta o contexto e despacha para UI
    ========================================================= */

  function render() {
    try {
      const periodoVisivel = DataHelper.getPeriodoVisivel();
      STATE.periodoSelecionado = periodoVisivel;

      const periodo = DataHelper.getPeriodoObj(
        periodoVisivel.ano,
        periodoVisivel.mes,
      );
      const periodoAtual = DataHelper.getPeriodoObj(
        new Date().getFullYear(),
        new Date().getMonth(),
      );
      const ehMesAtual =
        periodoVisivel.ano === periodoAtual.ano &&
        periodoVisivel.mes === periodoAtual.mes;

      const dias = DOM.extrairDias(periodoVisivel);

      // ── Localizar o dia de hoje ──────────────────────────────────────
      let diaHoje = dias.find((x) => x.isToday) || null;
      let domBatidas;

      if (!diaHoje) {
        // Mês histórico: v-present aponta para hoje mas não está em `dias`
        const elHoje = document.querySelector(
          ".v-calendar-weekly__day.v-present",
        );
        if (!elHoje) return; // calendário ainda não carregou

        const labelHoje = elHoje.querySelector(".v-calendar-weekly__day-label");
        const numHoje = labelHoje ? Number(labelHoje.textContent.trim()) : 0;
        if (!numHoje) return;

        const domBrutas = [...elHoje.querySelectorAll(".batida")]
          .filter((x) => !x.classList.contains("prevista"))
          .map((x) => x.textContent.trim());
        domBatidas = PunchMemory.merge(
          todayDateStr(),
          ManualPunches.merge(todayDateStr(), domBrutas).batidas,
          true,
        ).batidas;

        const dataHoje = new Date(periodoAtual.ano, periodoAtual.mes, numHoje);
        const isBusinessDay =
          dataHoje.getDay() !== 0 && dataHoje.getDay() !== 6;
        // Stub mínimo para _applyEventEngine abaixo
        diaHoje = {
          elemento: elHoje,
          data: dataHoje,
          isToday: true,
          isFuture: false,
          isHoliday: false,
          isBusinessDay,
          isWeekend: DataHelper.isWeekend(dataHoje),
          semana: DataHelper.getWeekNumber(dataHoje),
          diaSemana: DataHelper.DIAS_SEMANA[dataHoje.getDay()],
          batidas: domBatidas,
          trabalhado: 0,
          saldo: 0,
        };
      } else {
        domBatidas = diaHoje.batidas;
      }

      // ── EventEngine: fonte única de verdade para batidas de hoje ─────
      const workday = WorkdayStore.syncFromDom(domBatidas);
      const { effectiveBatidas, actual, frozen } = EventEngine.resolve(
        workday,
        domBatidas,
      );
      const trabalhado =
        effectiveBatidas.length > 0
          ? Jornada.calcularTrabalhado(effectiveBatidas)
          : 0;
      // Dia útil cobra a carga diária; fim de semana/feriado trabalhado é só crédito
      const diaUtilHoje = diaHoje.isDiaUtil ?? diaHoje.isBusinessDay;
      const saldoEfetivoBruto = !diaHoje.isBusinessDay && effectiveBatidas.length === 0
        ? 0
        : diaUtilHoje
          ? trabalhado - CONFIG.CARGA_DIARIA
          : trabalhado;
      const emTolerancia =
        diaHoje.isBusinessDay &&
        effectiveBatidas.length > 0 &&
        Math.abs(saldoEfetivoBruto) <= CONFIG.TOLERANCIA;

      diaHoje = Object.assign({}, diaHoje, {
        batidas: effectiveBatidas,
        trabalhado,
        saldo: saldoEfetivoBruto,
        saldoEfetivo: emTolerancia ? 0 : saldoEfetivoBruto,
        frozen,
        actual,
        workday,
      });

      // ── Relatório mensal ─────────────────────────────────────────────
      const relatorio = Relatorio.gerarMensal(dias, periodo);

      // Saldo que a saída ideal compensa: banco de horas (ativo e lido) ou o
      // saldo do mês até ontem. Vendo outro mês, usa o último publicado.
      const hojeStrRef = todayDateStr();
      const prevRef = SharedStore.get("ahg_shared_state", null);
      const prevRefOk = prevRef && prevRef.date === hojeStrRef ? prevRef : null;
      const banco = BancoHoras.saldo();
      const referencia = banco
        ? { saldo: banco.min, fonte: "banco" }
        : ehMesAtual
          ? { saldo: relatorio.resumo.saldoMesAteOntem, fonte: "mes" }
          : {
              saldo: prevRefOk?.saldoCompensar ?? 0,
              fonte: prevRefOk?.fonteCompensar || "mes",
            };
      // dentro da tolerância não há o que compensar
      const saldoCompensar =
        Math.abs(referencia.saldo) <= CONFIG.TOLERANCIA ? 0 : referencia.saldo;

      // ── RuleEngine ───────────────────────────────────────────────────
      STATE.ruleResults = RuleEngine.evaluate(
        diaHoje.batidas,
        diaHoje.trabalhado,
      );

      // ── Jornada ──────────────────────────────────────────────────────
      const jornadaHoje = Jornada.calcularDia(diaHoje, saldoCompensar);
      jornadaHoje.saidas.fonteIdeal = referencia.fonte;

      if (frozen) {
        jornadaHoje.saidas = {
          h6: null,
          h8: null,
          h10: null,
          saidaIdeal: null,
          actualExit: actual["WORK_END"]?.time || null,
        };
        jornadaHoje.estado = { codigo: "ENCERRADO", label: "🛫 Encerrado" };
      }

      const ctx = {
        dias,
        periodo,
        relatorio,
        // A UI lê o dia de hoje e o banco (quando ativo) a partir do resumo
        resumo: {
          ...relatorio.resumo,
          diaHoje,
          banco,
        },
        jornadaHoje,
        frozen,
        ruleResults: STATE.ruleResults,
        workday,
      };

      checarNotifs(ctx);
      FeriasAviso.checar((diaHoje.batidas || []).length);

      // Estado compartilhado: motor reserva + resumo na página de batida
      {
        const hojeStr = todayDateStr();
        const prev = SharedStore.get("ahg_shared_state", null);
        const prevOk = prev && prev.date === hojeStr ? prev : null;
        SharedStore.set("ahg_shared_state", {
          date: hojeStr,
          updatedAt: Date.now(),
          frozen,
          entries: workday.entries.map((e) => ({ type: e.type, time: e.time })),
          batidas: diaHoje.batidas,
          manuais: diaHoje.manuais || [],
          // saldo que a saída ideal compensa (motor reserva + resumo da batida)
          saldoCompensar,
          fonteCompensar: referencia.fonte,
          // vendo outro mês: mantém o saldo do mês atual já publicado
          saldoMes: ehMesAtual
            ? relatorio.resumo.saldoMes
            : (prevOk?.saldoMes ?? null),
        });
      }

      if (document.hidden) return;

      const p = document.getElementById("ahg-panel");
      if (!p) return;

      UI.render(ctx);
      Calendario.render(dias);
    } catch (e) {
      console.error("[AHGORA PANEL]", e);
    }
  }

  /* =========================================================
       INIT
    ========================================================= */

  function start() {
    injectCSS();
    criarEstrutura();

    // Housekeeping on startup
    WorkdayStore.pruneOld(35);
    ManualPunches.prune(400);
    render();
    NotifScheduler.recover(todayDateStr());

    // Quando a aba volta ao foco: re-verifica imediatamente
    // (cobre o caso de notificações perdidas enquanto a aba estava oculta)
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "visible") render();
    });

    // MutationObserver: recalcula quando o calendário mudar de mês
    const calendario = document.querySelector(".v-calendar-weekly");
    if (calendario) {
      const observer = new MutationObserver(() => {
        // Pequeno debounce para aguardar o DOM estabilizar
        clearTimeout(START._obsTimer);
        START._obsTimer = setTimeout(() => {
          const novoPeriodo = DataHelper.getPeriodoVisivel();
          const anterior = STATE.periodoSelecionado;
          if (
            novoPeriodo.ano !== anterior.ano ||
            novoPeriodo.mes !== anterior.mes
          ) {
            console.log("[AHGORA PANEL] mês alterado →", novoPeriodo);
            render();
          }
        }, 300);
      });
      observer.observe(calendario, {
        childList: true,
        subtree: true,
        characterData: true,
      });
    }

    // Relógio em Worker: roda mesmo com a aba oculta
    Ticker.on(1000, () => NotifScheduler.tick()); // dispara notificações vencidas
    Ticker.on(30000, () => render()); // recalcula e checa avisos
    Ticker.on(5000, () => {
      // auto-refresh
      if (Date.now() >= STATE.nextRefresh) {
        STATE.nextRefresh = Date.now() + CONFIG.AUTO_REFRESH_MIN * 60 * 1000;
        console.log("[AHGORA PANEL] recarregando página...");
        window.top.location = CONFIG.URL_REFRESH;
      }
    });
    Ticker.on(1000, () => LunchLive.tick()); // atualiza a janela de retorno do almoço
    Ticker.on(30000, () => BancoHoras.capturar()); // saldo do banco, se visível neste frame
    PunchSync.init();
    Ticker.on(2000, () => PunchSync.tick()); // recarga após registrar o ponto
    MirrorBeat.beat(); // marca o espelho como aberto imediatamente
    try {
      GM_setValue(SessionGuard.KEY, 0); // sessão ok: o próximo logout alerta de imediato
    } catch {
      /* silent */
    }
    Ticker.on(5000, () => MirrorBeat.beat()); // sinal de vida (roda também em aba oculta)
    Ticker.start();
  }

  // Namespace auxiliar para o timer do observer
  const START = {};

  /* =========================================================
       Aguarda calendário e inicia
    ========================================================= */

  const initInterval = setInterval(() => {
    if (document.querySelector(".v-calendar-weekly")) {
      clearInterval(initInterval);
      start();
    }
  }, 1000);

  /* =========================================================
       Funções de teste expostas no console
    ========================================================= */

  window.ahgTestNotif = function () {
    notif(
      `teste-${Date.now()}`,
      "🧪 Teste Ahgora",
      "Notificação de teste.",
      false,
      0,
    );
  };

  window.ahgTestBatida = function () {
    const url = DOM.getBatidaUrl();
    console.log("[AHGORA PANEL] TEST URL:", url);
    notif(
      `batida-${Date.now()}`,
      "🧪 Teste de Batida",
      "Clique para abrir a tela de registro.",
      true,
      0,
    );
  };

  window.ahgTestAlertas = function (tipo = "h8") {
    const minutos = Array.isArray(CONFIG.NOTIFICACOES[tipo])
      ? CONFIG.NOTIFICACOES[tipo]
      : [];
    minutos.forEach((min, idx) => {
      setTimeout(() => {
        notif(
          `teste-${tipo}-${min}-${Date.now()}`,
          `🧪 Teste ${tipo}`,
          `Faltam ${min} minuto${min > 1 ? "s" : ""}.`,
          min <= 3,
          0,
        );
      }, idx * 2000);
    });
    setTimeout(() => {
      notif(
        `teste-${tipo}-atingido-${Date.now()}`,
        `✅ Teste ${tipo}`,
        "Limite atingido.",
        true,
        0,
      );
    }, minutos.length * 2000);
  };

  window.ahgTestTudo = function () {
    Object.keys(CONFIG.NOTIFICACOES)
      .filter((k) => Array.isArray(CONFIG.NOTIFICACOES[k]))
      .forEach((tipo, idx) => {
        setTimeout(() => window.ahgTestAlertas(tipo), idx * 15000);
      });
  };
  window.ahgTestAlmocoLive = function () {
    LunchLive.start();
    notif(
      `dbg-lunchlive-${Date.now()}`,
      "🍽️ Hora do almoço!",
      LunchLive.corpo(),
      true,
      0,
      { tag: LunchLive.TAG },
    );
  };
  window.ahgStopAlmocoLive = () => LunchLive.stop();

  /* =========================================================
       Top window — recebe mensagens do iframe e dispara notificações
    ========================================================= */

  pedirNotif();

  try {
    const code = localStorage
      .getItem("@batidaOnline/companyCodeDefault")
      ?.trim();
    if (code) GM_setValue("ahg_company_code", code);
  } catch {
    /* silent */
  }

  const IS_TOP = window.top === window;
  if (IS_TOP) {
    console.log("[AHGORA PANEL] TOP WINDOW");

    // Recebe pedidos de notificação vindos do iframe e dispara via GM_notification
    window.addEventListener("message", (e) => {
      if (!e.data || e.data.type !== "AHG_NOTIF") return;
      // Só aceita pedidos vindos de páginas da própria Ahgora
      if (!/^https:\/\/([a-z0-9-]+\.)*ahgora\.com\.br$/.test(e.origin)) return;
      const { id, title, body, urgente, ttlMs, acao } = e.data;
      notif(id, title, body, urgente, ttlMs ?? 60 * 1000, acao ? { acao } : {});
    });

    const naBatida = location.pathname.includes("/novabatidaonline");
    if (naBatida) {
      PunchSignal.attach();
      PunchSummary.init(); // cartão "Resumo do dia" (antes de Ticker.start())
    }

    // Motor reserva: só atua quando o espelho NÃO está ativo, e só em uma aba
    const motorReserva = () => !MirrorBeat.isOpen() && Leader.isLeader();
    Ticker.on(1000, () => {
      if (motorReserva()) NotifScheduler.tick(); // dispara o que venceu
    });
    Ticker.on(60000, () => {
      if (motorReserva()) NotifScheduler.ensureStatic(); // garante lembretes do dia
    });

    // Alerta de sessão expirada
    Ticker.on(5000, () => SessionGuard.check());
    // O saldo do banco fica no topo da página: o frame de topo também tenta ler
    Ticker.on(30000, () => BancoHoras.capturar());

    // Recarga periódica: só na página do espelho, e nunca na tela de login
    if (!naBatida) {
      let topDeadline = Date.now() + CONFIG.AUTO_REFRESH_MIN * 60 * 1000;
      Ticker.on(5000, () => {
        if (Date.now() < topDeadline) return;
        // Só recarrega o espelho. Outras telas (justificativas, solicitações, login)
        // ou um campo em edição adiam a recarga para não perder o que foi digitado.
        const ae = document.activeElement;
        const editando =
          ae &&
          (ae.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(ae.tagName));
        if (
          SessionGuard.isLoginPage() ||
          !SessionGuard.naPaginaEspelho() ||
          editando
        ) {
          topDeadline = Date.now() + 60 * 1000;
          return;
        }
        topDeadline = Infinity;
        console.log("[AHGORA PANEL] reload top");
        location.reload();
      });
    }

    Ticker.start();
    return;
  }
})();
