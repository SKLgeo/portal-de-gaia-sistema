/* Painel Portal de Gaia — aba Estoque.
   Lista todos os produtos com o número (#001...), a quantidade e a situação do anúncio.
   Muda quantidade (− / + / digitando) e liga/desliga anúncios, um por um ou vários de uma vez.
   Quantidade 0 = "Esgotado" na loja (o banco marca sozinho). Vazio = não controla quantidade.
   Toda mudança de quantidade fica no histórico (tabela estoque_movimentos, gravada pelo banco). */
(function () {
  "use strict";
  var P = window.GAIA_PAINEL, sb = P.sb, $ = P.$, esc = P.esc, toast = P.toast, erroMsg = P.erroMsg, estado = P.estado;
  var selecionados = {}, timers = {}, CHAVE_BAIXO = "gaia_estoque_baixo";

  function reais(v) { return Number(v || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" }); }
  function url(u) { if (!u) return ""; return /^(https?:|data:|blob:)/.test(u) ? u : window.GAIA.loja + u; }
  function num(c) { return "#" + String(c || 0).padStart(3, "0"); }
  function semAcento(s) { return String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase(); }
  function precoFinal(p) { return p.preco_promocional != null && Number(p.preco_promocional) < Number(p.preco) ? Number(p.preco_promocional) : Number(p.preco); }
  function nomeSetor(id) { var s = estado.setores.find(function (x) { return x.id === id; }); return s ? s.nome : "Sem setor"; }
  function limiteBaixo() { try { var v = parseInt(localStorage.getItem(CHAVE_BAIXO), 10); return isNaN(v) ? 3 : v; } catch (e) { return 3; } }
  function produto(id) { return estado.produtos.find(function (p) { return p.id === id; }); }
  function situacao(p) {
    if (!p.ativo) return "escondido";
    if (p.esgotado || p.estoque === 0) return "esgotado";
    if (p.estoque != null && p.estoque <= limiteBaixo()) return "baixo";
    return "ok";
  }

  // ---------- resumo ----------
  function desenharResumo() {
    var ps = estado.produtos, b = limiteBaixo();
    var naLoja = ps.filter(function (p) { return p.ativo; }).length;
    var esgot = ps.filter(function (p) { return p.esgotado || p.estoque === 0; }).length;
    var baixo = ps.filter(function (p) { return p.estoque != null && p.estoque > 0 && p.estoque <= b; }).length;
    var semQtd = ps.filter(function (p) { return p.estoque == null; }).length;
    var unid = ps.reduce(function (t, p) { return t + (p.estoque || 0); }, 0);
    var valor = ps.reduce(function (t, p) { return t + (p.estoque || 0) * precoFinal(p); }, 0);
    $("estResumo").innerHTML = [
      ["Produtos cadastrados", ps.length, naLoja + " na loja · " + (ps.length - naLoja) + " escondidos", "", ""],
      ["Unidades em estoque", unid.toLocaleString("pt-BR"), semQtd ? semQtd + " sem quantidade definida" : "todos com quantidade", "", "semqtd"],
      ["Valor em estoque", reais(valor), "pelo preço de venda atual", "roxo", ""],
      ["Esgotados", esgot, "aparecem como “Esgotado” na loja", esgot ? "alerta" : "", "esgotado"],
      ["Estoque baixo", baixo, "com " + b + " ou menos unidades", baixo ? "atencao" : "", "baixo"]
    ].map(function (k) {
      return '<button class="kpi est-kpi ' + k[3] + '"' + (k[4] ? ' data-filtrar="' + k[4] + '"' : " disabled") + "><span>" + k[0] + "</span><strong>" + k[1] + "</strong><small>" + k[2] + "</small></button>";
    }).join("");
  }

  // ---------- lista ----------
  function filtrados() {
    var t = semAcento($("estBusca").value).trim(), setor = $("estSetor").value, sit = $("estSituacao").value, ord = $("estOrdem").value, b = limiteBaixo();
    var codigoBuscado = /^#?\d+$/.test(t) ? parseInt(t.replace("#", ""), 10) : null;
    var l = estado.produtos.filter(function (p) {
      if (setor && (setor === "__sem" ? p.setor_id : p.setor_id !== setor)) return false;
      if (t && !(codigoBuscado != null ? p.codigo === codigoBuscado : semAcento(p.nome).indexOf(t) >= 0)) return false;
      if (sit === "loja" && !p.ativo) return false;
      if (sit === "escondido" && p.ativo) return false;
      if (sit === "esgotado" && !(p.esgotado || p.estoque === 0)) return false;
      if (sit === "baixo" && !(p.estoque != null && p.estoque > 0 && p.estoque <= b)) return false;
      if (sit === "semqtd" && p.estoque != null) return false;
      return true;
    });
    l.sort(function (a, c) {
      if (ord === "nome") return a.nome.localeCompare(c.nome, "pt-BR");
      if (ord === "qtd") return (a.estoque == null ? 1e9 : a.estoque) - (c.estoque == null ? 1e9 : c.estoque) || a.codigo - c.codigo;
      if (ord === "recentes") return new Date(c.criado_em) - new Date(a.criado_em);
      if (ord === "setor") return nomeSetor(a.setor_id).localeCompare(nomeSetor(c.setor_id), "pt-BR") || a.codigo - c.codigo;
      return a.codigo - c.codigo;
    });
    return l;
  }
  function linhaHTML(p) {
    var f = (p.imagens || [])[0], s = situacao(p);
    var selo = { escondido: '<span class="etq cinza">Escondido</span>', esgotado: '<span class="etq verm">Esgotado</span>', baixo: '<span class="etq ouro">Estoque baixo</span>', ok: "" }[s];
    return '<div class="est-linha est-' + s + '" data-id="' + p.id + '">' +
      '<label class="est-sel" aria-label="Selecionar ' + esc(p.nome) + '"><input type="checkbox" data-sel="' + p.id + '"' + (selecionados[p.id] ? " checked" : "") + "></label>" +
      '<span class="est-num">' + num(p.codigo) + "</span>" +
      '<span class="est-foto">' + (f ? '<img src="' + esc(url(f)) + '" alt="" loading="lazy">' : "✦") + "</span>" +
      '<div class="est-nome"><span class="est-num-cel">' + num(p.codigo) + "</span><strong>" + esc(p.nome) + "</strong><small>" + esc(nomeSetor(p.setor_id)) + " · " + reais(precoFinal(p)) +
      " · cadastrado em " + new Date(p.criado_em).toLocaleDateString("pt-BR") + "</small>" + (selo ? '<span class="est-selo">' + selo + "</span>" : "") + "</div>" +
      '<div class="est-qtd"><button type="button" data-mais="-1" aria-label="Tirar uma unidade de ' + esc(p.nome) + '">−</button>' +
      '<input type="text" inputmode="numeric" data-qtd="' + p.id + '" value="' + (p.estoque == null ? "" : p.estoque) + '" placeholder="—" aria-label="Quantidade de ' + esc(p.nome) + '" maxlength="6">' +
      '<button type="button" data-mais="1" aria-label="Pôr uma unidade de ' + esc(p.nome) + '">+</button><span class="est-salvo" aria-live="polite"></span></div>' +
      '<label class="est-anuncio"><input type="checkbox" role="switch" data-ativo="' + p.id + '"' + (p.ativo ? " checked" : "") + '><span class="chave" aria-hidden="true"></span><span class="txt">' + (p.ativo ? "Na loja" : "Escondido") + "</span></label>" +
      '<div class="est-acoes"><button type="button" class="btn claro mini" data-hist="' + p.id + '" title="Histórico da quantidade">🕘</button><button type="button" class="btn claro mini" data-editar="' + p.id + '" title="Editar produto">✏️</button></div>' +
      "</div>";
  }
  function desenharLista() {
    var l = filtrados();
    $("estContagem").textContent = l.length + (l.length === 1 ? " produto" : " produtos") + (l.length !== estado.produtos.length ? " de " + estado.produtos.length : "");
    $("estLista").innerHTML = l.length ? l.map(linhaHTML).join("") : '<p class="vazio">Nenhum produto com esses filtros.</p>';
    $("estTodos").checked = l.length > 0 && l.every(function (p) { return selecionados[p.id]; });
    atualizarBarraSelecao();
  }
  function desenhar() {
    var atual = $("estSetor").value;
    $("estSetor").innerHTML = '<option value="">Todos os setores</option>' + estado.setores.map(function (s) { return '<option value="' + s.id + '">' + esc(s.nome) + "</option>"; }).join("") + '<option value="__sem">Sem setor</option>';
    $("estSetor").value = atual;
    $("estLimite").value = limiteBaixo();
    desenharResumo(); desenharLista();
  }

  // ---------- quantidade ----------
  function marcarSalvo(id, texto, erro) {
    var l = $("estLista").querySelector('[data-id="' + id + '"] .est-salvo'); if (!l) return;
    l.textContent = texto; l.className = "est-salvo" + (erro ? " erro" : "");
    clearTimeout(l._t); l._t = setTimeout(function () { l.textContent = ""; }, 2200);
  }
  function salvarQtd(id, valor) {
    var p = produto(id); if (!p) return;
    var antes = { estoque: p.estoque, esgotado: p.esgotado };
    p.estoque = valor; if (valor != null) p.esgotado = valor === 0;
    redesenharLinha(id); desenharResumo(); marcarSalvo(id, "salvando…");
    clearTimeout(timers[id]);
    timers[id] = setTimeout(function () {
      sb.from("produtos").update({ estoque: valor }).eq("id", id).select("id, estoque, esgotado, ativo").single().then(function (r) {
        if (r.error) { p.estoque = antes.estoque; p.esgotado = antes.esgotado; redesenharLinha(id); desenharResumo(); marcarSalvo(id, "não salvou", true); toast(erroMsg(r.error), true); return; }
        p.estoque = r.data.estoque; p.esgotado = r.data.esgotado;
        redesenharLinha(id); desenharResumo(); marcarSalvo(id, "✓ salvo");
      });
    }, 500);
  }
  function redesenharLinha(id) {
    var el = $("estLista").querySelector('[data-id="' + id + '"]'), p = produto(id);
    if (!el || !p) return;
    var foco = document.activeElement && el.contains(document.activeElement) ? document.activeElement.getAttribute("data-qtd") : null;
    var tmp = document.createElement("div"); tmp.innerHTML = linhaHTML(p);
    var novo = tmp.firstChild; el.replaceWith(novo);
    if (foco) { var i = novo.querySelector("[data-qtd]"); i.focus(); i.setSelectionRange(i.value.length, i.value.length); }
  }
  function lerQtd(txt) {
    txt = String(txt || "").replace(/\D/g, "");
    if (txt === "") return null;
    return Math.min(999999, parseInt(txt, 10));
  }

  // ---------- anúncio (ativo) ----------
  function definirAtivo(ids, ativo) {
    if (!ids.length) return Promise.resolve();
    ids.forEach(function (id) { var p = produto(id); if (p) p.ativo = ativo; });
    desenharResumo(); desenharLista();
    return sb.from("produtos").update({ ativo: ativo }).in("id", ids).select("id, ativo").then(function (r) {
      if (r.error) {
        ids.forEach(function (id) { var p = produto(id); if (p) p.ativo = !ativo; });
        desenharResumo(); desenharLista(); toast(erroMsg(r.error), true); return;
      }
      toast(ativo ? "✦ " + (ids.length === 1 ? "Anúncio ligado: já aparece na loja" : ids.length + " anúncios ligados") : (ids.length === 1 ? "Anúncio desligado: saiu da loja" : ids.length + " anúncios desligados"));
    });
  }

  // ---------- seleção em lote ----------
  function idsSelecionados() { return Object.keys(selecionados).filter(function (k) { return selecionados[k] && produto(k); }); }
  function atualizarBarraSelecao() {
    var n = idsSelecionados().length;
    $("estBarra").hidden = !n;
    $("estBarraTxt").textContent = n + (n === 1 ? " produto selecionado" : " produtos selecionados");
  }

  // ---------- histórico ----------
  function abrirHistorico(id) {
    var p = produto(id); if (!p) return;
    $("dlgEstHistTitulo").textContent = num(p.codigo) + " · " + p.nome;
    $("estHistLista").innerHTML = '<p class="carregando">Carregando…</p>';
    $("dlgEstHist").showModal();
    sb.from("estoque_movimentos").select("*").eq("produto_id", id).order("criado_em", { ascending: false }).limit(50).then(function (r) {
      if (r.error) { $("estHistLista").innerHTML = '<p class="erro">' + esc(erroMsg(r.error)) + "</p>"; return; }
      var l = r.data || [];
      $("estHistLista").innerHTML = l.length ? "<ul class=\"est-hist\">" + l.map(function (m) {
        var de = m.anterior == null ? "sem controle" : m.anterior, para = m.novo == null ? "sem controle" : m.novo;
        var dif = m.anterior != null && m.novo != null ? m.novo - m.anterior : null;
        return "<li><span class=\"quando\">" + new Date(m.criado_em).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", year: "2-digit", hour: "2-digit", minute: "2-digit" }) + "</span>" +
          "<span class=\"mov\">" + de + " → <b>" + para + "</b>" + (dif ? ' <em class="' + (dif > 0 ? "entrou" : "saiu") + '">' + (dif > 0 ? "+" : "") + dif + "</em>" : "") + "</span>" +
          "<span class=\"quem\">" + esc(m.usuario_nome || "—") + "</span></li>";
      }).join("") + "</ul>" : '<p class="vazio">Nenhuma mudança de quantidade registrada ainda.</p>';
    });
  }

  // ---------- planilha ----------
  function baixarPlanilha() {
    var l = filtrados(), sep = ";";
    var linhas = [["Nº", "Produto", "Setor", "Preço (R$)", "Quantidade", "Situação", "Cadastrado em"]].concat(l.map(function (p) {
      var s = { escondido: "Escondido", esgotado: "Esgotado", baixo: "Estoque baixo", ok: "Na loja" }[situacao(p)];
      return [num(p.codigo), p.nome, nomeSetor(p.setor_id), precoFinal(p).toFixed(2).replace(".", ","), p.estoque == null ? "" : p.estoque, s, new Date(p.criado_em).toLocaleDateString("pt-BR")];
    }));
    var csv = "﻿" + linhas.map(function (c) { return c.map(function (v) { v = String(v); return /[;"\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; }).join(sep); }).join("\r\n");
    var a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    a.download = "estoque-portal-de-gaia-" + new Date().toISOString().slice(0, 10) + ".csv";
    document.body.appendChild(a); a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 500);
  }

  // ---------- eventos ----------
  ["estBusca"].forEach(function (id) { $(id).addEventListener("input", desenharLista); });
  ["estSetor", "estSituacao", "estOrdem"].forEach(function (id) { $(id).addEventListener("change", desenharLista); });
  $("estLimite").addEventListener("change", function () {
    var v = Math.max(0, Math.min(999, parseInt(this.value, 10) || 0));
    try { localStorage.setItem(CHAVE_BAIXO, String(v)); } catch (e) {}
    desenhar();
  });
  $("estResumo").addEventListener("click", function (e) {
    var k = e.target.closest("[data-filtrar]"); if (!k) return;
    $("estSituacao").value = k.dataset.filtrar; desenharLista();
    $("estLista").scrollIntoView({ behavior: "smooth", block: "start" });
  });
  $("estPlanilha").onclick = baixarPlanilha;
  $("estTodos").addEventListener("change", function () {
    var marcar = this.checked; filtrados().forEach(function (p) { selecionados[p.id] = marcar; }); desenharLista();
  });
  $("estLimparSel").onclick = function () { selecionados = {}; desenharLista(); };
  $("estLigar").onclick = function () { definirAtivo(idsSelecionados(), true); };
  $("estDesligar").onclick = function () { definirAtivo(idsSelecionados(), false); };
  $("estQtdLote").onclick = function () {
    var ids = idsSelecionados(); if (!ids.length) return;
    var v = prompt("Quantidade para os " + ids.length + " produtos selecionados.\nDeixe vazio para “não controlar quantidade”:", "");
    if (v === null) return;
    var q = lerQtd(v);
    var antes = {};
    ids.forEach(function (id) { var p = produto(id); antes[id] = { estoque: p.estoque, esgotado: p.esgotado }; p.estoque = q; if (q != null) p.esgotado = q === 0; });
    desenhar();
    sb.from("produtos").update({ estoque: q }).in("id", ids).select("id, estoque, esgotado").then(function (r) {
      if (r.error) { ids.forEach(function (id) { var p = produto(id); p.estoque = antes[id].estoque; p.esgotado = antes[id].esgotado; }); desenhar(); toast(erroMsg(r.error), true); return; }
      (r.data || []).forEach(function (d) { var p = produto(d.id); if (p) { p.estoque = d.estoque; p.esgotado = d.esgotado; } });
      desenhar(); toast("✦ Quantidade " + (q == null ? "liberada (sem controle)" : "definida em " + q) + " para " + ids.length + " produtos");
    });
  };
  $("estLista").addEventListener("click", function (e) {
    var b = e.target.closest("[data-mais]");
    if (b) {
      var id = b.closest("[data-id]").dataset.id, p = produto(id);
      var atual = p.estoque == null ? 0 : p.estoque;
      salvarQtd(id, Math.max(0, atual + (+b.dataset.mais)));
      return;
    }
    var h = e.target.closest("[data-hist]"); if (h) { abrirHistorico(h.dataset.hist); return; }
    var ed = e.target.closest("[data-editar]"); if (ed) { P.abrirProduto(produto(ed.dataset.editar)); return; }
  });
  $("estLista").addEventListener("change", function (e) {
    var s = e.target.closest("[data-sel]"); if (s) { selecionados[s.dataset.sel] = s.checked; atualizarBarraSelecao(); return; }
    var a = e.target.closest("[data-ativo]"); if (a) { definirAtivo([a.dataset.ativo], a.checked); return; }
    var q = e.target.closest("[data-qtd]");
    if (q) {
      var p = produto(q.dataset.qtd), v = lerQtd(q.value);
      if (v !== p.estoque) salvarQtd(p.id, v); else q.value = p.estoque == null ? "" : p.estoque;
    }
  });
  $("estLista").addEventListener("keydown", function (e) {
    var q = e.target.closest("[data-qtd]"); if (!q) return;
    if (e.key === "Enter") { e.preventDefault(); q.blur(); }
    if (e.key === "ArrowUp" || e.key === "ArrowDown") { e.preventDefault(); var p = produto(q.dataset.qtd); salvarQtd(p.id, Math.max(0, (p.estoque || 0) + (e.key === "ArrowUp" ? 1 : -1))); }
  });
  $("estLista").addEventListener("input", function (e) { var q = e.target.closest("[data-qtd]"); if (q) q.value = q.value.replace(/\D/g, ""); });

  window.GaiaEstoque = { desenhar: desenhar };
})();
