// Les Fromages Jean-Paul — étiquettes du plateau de fromages (PDF à imprimer)
// Utilisé par la page « Ma commande » des gourmets et par l'onglet Produits de l'appli de JP.
// Pour chaque fromage : deux étiquettes identiques (devant / derrière), entourées d'un pointillé de découpe.
// On peut aussi ajouter des étiquettes sur mesure (nom, lait, affinage), gardées sur l'appareil.
(function () {
  'use strict';
  var LAITS = { vache: 'Vache', chevre: 'Chèvre', brebis: 'Brebis', melange: 'Mélange', porc: 'Porc', aucun: 'Sans logo' };
  var PICTOS = { vache: 'vache', chevre: 'chevre', brebis: 'brebis', porc: 'porc', melange: 'vache' };
  var FROMAGES = { vache: 1, chevre: 1, brebis: 1, melange: 1 };
  var CLE_PERSO = 'fjp_etiquettes_perso';
  var etat = {};   // clé -> { ouvert, produits, base, cocherTout }

  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function lirePerso() { try { return JSON.parse(localStorage.getItem(CLE_PERSO) || '[]') || []; } catch (e) { return []; } }
  function ecrirePerso(l) { try { localStorage.setItem(CLE_PERSO, JSON.stringify(l)); } catch (e) {} }

  // « Comté 10/15 mois » → Comté / Affiné 10 à 15 mois ; « Saint-Nectaire fermier, 4 semaines · entier » → Affiné 4 semaines ;
  // description « Plus de 8 mois d'affinage » → reprise telle quelle
  function nomEtAffinage(x) {
    var morceaux = String(x.nom || '').split(', '), nom = morceaux[0].trim(), lib = morceaux.slice(1).join(', '), aff = '';
    var m = /^(.*\S)\s+(\d+)\s*\/\s*(\d+)\s*mois$/i.exec(nom);
    if (m) { nom = m[1]; aff = 'Affiné ' + m[2] + ' à ' + m[3] + ' mois'; }
    var m2 = /^(\d+(?:[,.]\d+)?\s*(?:semaines?|mois|ans?))\b/i.exec(lib);
    if (!aff && m2) aff = 'Affiné ' + m2[1];
    if (!aff && x.description) {
      var phr = String(x.description).split(/[.!\n]/).filter(function (p) { return /affin/i.test(p) && /\d/.test(p); })[0];
      if (phr) aff = phr.trim();
    }
    return { nom: nom, affinage: aff };
  }
  // Lignes d'une commande (ou produits du catalogue) → un produit par nom
  function produitsDepuis(lignes, cocher) {
    var vus = {}, l = [];
    (lignes || []).forEach(function (x) {
      if (x.retiree) return;
      var na = nomEtAffinage(x);
      if (!na.nom || vus[na.nom]) return;
      vus[na.nom] = 1;
      l.push({ nom: na.nom, affinage: na.affinage, lait: x.lait, coche: cocher === false ? false : !!FROMAGES[x.lait] });
    });
    return l;
  }

  function styles() {
    if (document.getElementById('fe-styles')) return;
    var st = document.createElement('style');
    st.id = 'fe-styles';
    st.textContent =
      '.fe-carte{padding-top:6px;padding-bottom:6px}' +
      '.fe-titre{width:100%;display:flex;justify-content:space-between;align-items:center;gap:12px;min-height:48px;background:none;border:0;padding:4px 0;font:inherit;font-size:17px;font-weight:800;color:var(--canard,#0B6E78);cursor:pointer;text-align:left}' +
      '.fe-titre>span:last-child{font-size:24px}' +
      '.fe-titre .fe-t{display:flex;align-items:center;gap:10px}' +
      '.fe-vedette{background:#FDF0D5;border:2px solid #F5A623}' +
      'section.fe-carte button.fe-titre .fe-t>span{font-size:17px;line-height:1.25}' +
      'section.fe-carte button.fe-titre svg{flex:none;width:26px;height:26px}' +
      'section.fe-vedette button.fe-titre{color:#7A4B00}' +
      'section.fe-vedette button.fe-titre .fe-t>span{font-size:18px}' +
      'section.fe-vedette button.fe-titre .fe-sous{display:block;font-size:13px;font-weight:600;line-height:1.3;color:#7A4B00;opacity:.85}' +
      '.fe-aide{font-size:14px;color:var(--texte-doux,#3D5560);margin:4px 0 8px}' +
      '.fe-liste{display:grid;grid-template-columns:repeat(auto-fill,minmax(220px,1fr));gap:6px 14px;margin:8px 0 12px}' +
      '.fe-choix{display:flex;align-items:center;gap:10px;min-height:44px;cursor:pointer;min-width:0}' +
      '.fe-choix input{width:22px;height:22px;flex:none;margin:0}' +
      '.fe-choix img{border-radius:7px;flex:none}' +
      '.fe-choix small{display:block;font-size:13px;color:var(--texte-doux,#3D5560)}' +
      '.fe-suppr{margin-left:auto;flex:none;background:none;border:0;color:#B3261E;font:inherit;font-size:13px;text-decoration:underline;cursor:pointer;min-height:44px;padding:0 4px}' +
      '.fe-perso{border-top:1px solid #EEF1F2;margin-top:6px;padding-top:10px}' +
      '.fe-perso h3{font-size:15px;margin:0 0 8px}' +
      '.fe-form{display:flex;flex-wrap:wrap;gap:8px;align-items:flex-end;margin-bottom:12px}' +
      '.fe-form label{display:flex;flex-direction:column;gap:4px;font-size:13px;font-weight:700;flex:1 1 150px;min-width:0}' +
      '.fe-form input,.fe-form select{min-height:44px;padding:0 10px;border:2px solid #D5E0E3;border-radius:12px;font:inherit;font-weight:400;background:#fff;box-sizing:border-box;width:100%}' +
      '.fe-petit{min-height:44px;padding:0 14px;border-radius:12px;border:2px solid var(--canard,#0B6E78);background:#fff;color:var(--canard,#0B6E78);font:inherit;font-weight:700;cursor:pointer}' +
      '.fe-tout{display:flex;gap:8px;flex-wrap:wrap;margin:4px 0}' +
      '.fe-pdf{width:100%;min-height:52px;border:0;border-radius:14px;background:var(--canard,#0B6E78);color:#fff;font:inherit;font-size:17px;font-weight:800;cursor:pointer}' +
      '.fe-pdf:disabled{opacity:.5;cursor:default}';
    document.head.appendChild(st);
  }

  function choix(cle, x, i, perso) {
    var e = etat[cle];
    return '<label class="fe-choix"><input type="checkbox" data-fe-cle="' + esc(cle) + '" data-fe-i="' + (perso ? 'p' : '') + i + '"' + (x.coche ? ' checked' : '') + '>' +
      (PICTOS[x.lait] ? '<img src="' + e.base + 'images/lait-' + PICTOS[x.lait] + '.png" alt="" width="26" height="26">' : '') +
      '<span>' + esc(x.nom) + (x.affinage ? '<small>' + esc(x.affinage) + '</small>' : '') + '</span>' +
      (perso ? '<button type="button" class="fe-suppr" data-fe-suppr="' + i + '" data-fe-cle2="' + esc(cle) + '" aria-label="Supprimer l’étiquette ' + esc(x.nom) + '">Supprimer</button>' : '') + '</label>';
  }
  function nbChoisis(cle) {
    var e = etat[cle];
    return e.produits.filter(function (x) { return x.coche; }).length + lirePerso().filter(function (x) { return x.coche !== false; }).length;
  }
  function interieur(cle) {
    var e = etat[cle], perso = lirePerso(), h = '';
    h += '<button type="button" class="fe-titre" data-fe-ouvrir="' + esc(cle) + '" aria-expanded="' + e.ouvert + '"><span class="fe-t">' +
      '<svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20.6 13.4 13.4 20.6a2 2 0 0 1-2.8 0L3 13V3h10l7.6 7.6a2 2 0 0 1 0 2.8z"/><circle cx="7.5" cy="7.5" r="1.5"/></svg>' +
      '<span>' + esc(e.titre) + (e.vedette && !e.ouvert ? '<span class="fe-sous">Imprimez les noms de vos fromages à piquer sur le plateau</span>' : '') + '</span></span><span aria-hidden="true">' + (e.ouvert ? '−' : '+') + '</span></button>';
    if (!e.ouvert) return h;
    h += '<p class="fe-aide">' + esc(e.aide) + ' Chaque fromage a deux étiquettes identiques, devant et derrière : découpez la paire sur les tirets, puis collez les deux étiquettes dos à dos sur un pic. Imprimez à 100 %.</p>';
    if (e.produits.length) {
      if (e.cocherTout) h += '<div class="fe-tout"><button type="button" class="fe-petit" data-fe-tout="' + esc(cle) + '" data-fe-val="1">Tout cocher</button><button type="button" class="fe-petit" data-fe-tout="' + esc(cle) + '" data-fe-val="0">Tout décocher</button></div>';
      h += '<div class="fe-liste">' + e.produits.map(function (x, i) { return choix(cle, x, i, false); }).join('') + '</div>';
    }
    h += '<div class="fe-perso"><h3>Étiquettes sur mesure</h3>';
    if (perso.length) h += '<div class="fe-liste">' + perso.map(function (x, i) { return choix(cle, { nom: x.nom, affinage: x.affinage, lait: x.lait, coche: x.coche !== false }, i, true); }).join('') + '</div>';
    h += '<div class="fe-form"><label>Nom du fromage<input type="text" maxlength="40" id="fe-nom-' + esc(cle) + '" placeholder="Ex. : Roquefort"></label>' +
      '<label>Lait<select id="fe-lait-' + esc(cle) + '">' + Object.keys(LAITS).map(function (k) { return '<option value="' + k + '">' + LAITS[k] + '</option>'; }).join('') + '</select></label>' +
      '<label>Affinage (facultatif)<input type="text" maxlength="40" id="fe-aff-' + esc(cle) + '" placeholder="Ex. : Affiné 3 mois"></label>' +
      '<button type="button" class="fe-petit" data-fe-ajout="' + esc(cle) + '">+ Ajouter</button></div></div>';
    var n = nbChoisis(cle);
    h += '<button type="button" class="fe-pdf" data-fe-pdf="' + esc(cle) + '"' + (n ? '' : ' disabled') + '>Télécharger ' + n + ' étiquette' + (n > 1 ? 's' : '') + ' (PDF)</button>';
    return h;
  }
  function redessiner(cle) {
    var el = document.getElementById('fe-' + cle);
    if (el) el.innerHTML = interieur(cle);
  }

  // Carte repliable. opts : { base: '' ou '../' (chemin des images), titre, aide, cocherTout }
  function carte(cle, produits, opts) {
    opts = opts || {};
    styles();
    var e = etat[cle];
    if (!e) e = etat[cle] = { ouvert: false, produits: produits || [] };
    e.base = opts.base || ''; e.titre = opts.titre || 'Étiquettes pour le plateau de fromages';
    e.aide = opts.aide || 'Choisissez les produits, ajoutez au besoin des étiquettes sur mesure, puis téléchargez la feuille A4.';
    e.cocherTout = !!opts.cocherTout; e.vedette = !!opts.vedette;
    return '<section class="carte fe-carte' + (e.vedette ? ' fe-vedette' : '') + '" id="fe-' + esc(cle) + '">' + interieur(cle) + '</section>';
  }

  function face(x, base) {
    var img = PICTOS[x.lait] ? '<img src="' + base + 'images/lait-' + PICTOS[x.lait] + '.png" alt="" style="width:30px;height:30px;border-radius:8px">' : '';
    return '<div style="display:flex;flex-direction:column;align-items:center;justify-content:center;gap:4px;padding:8px 10px;text-align:center">' + img +
      '<div style="font-family:Georgia,\'Times New Roman\',serif;font-weight:700;font-size:16px;line-height:1.12;color:#2B2118">' + esc(x.nom) + '</div>' +
      (x.affinage ? '<div style="font-family:Georgia,serif;font-style:italic;font-size:13px;color:#5C4A38">' + esc(x.affinage) + '</div>' : '') + '</div>';
  }
  function chargerOutilPdf() {
    if (window.html2pdf) return Promise.resolve();
    return new Promise(function (ok, ko) {
      var sc = document.createElement('script');
      sc.src = 'https://cdnjs.cloudflare.com/ajax/libs/html2pdf.js/0.10.1/html2pdf.bundle.min.js';
      sc.onload = ok; sc.onerror = ko; document.head.appendChild(sc);
    });
  }
  function telecharger(blob, nom) {
    var a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = nom;
    document.body.appendChild(a); a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 10000);
  }
  function pdf(cle, bouton) {
    var e = etat[cle]; if (!e) return;
    var choisis = e.produits.filter(function (x) { return x.coche; })
      .concat(lirePerso().filter(function (x) { return x.coche !== false; }));
    if (!choisis.length) return;
    var h = '<div style="width:718px;background:#fff;display:grid;grid-template-columns:repeat(2,332px);column-gap:26px;row-gap:22px;justify-content:center;padding-top:4px">';
    choisis.forEach(function (x) {
      var et = '<div style="display:flex;align-items:center;justify-content:center;width:156px;height:112px;box-sizing:border-box;border:1px solid #D9CFBF;border-radius:12px;background:#FFFDF7">' + face(x, e.base) + '</div>';
      h += '<div style="display:flex;gap:10px;padding:6px;border:1.5px dashed #8E9A9E;border-radius:18px;width:332px;box-sizing:border-box">' + et + et + '</div>';
    });
    h += '</div>';
    var libelle = bouton.textContent;
    bouton.disabled = true; bouton.textContent = 'Préparation…';
    var boite = document.createElement('div');
    boite.style.cssText = 'position:fixed;left:-10000px;top:0';
    boite.innerHTML = h;
    document.body.appendChild(boite);
    chargerOutilPdf().then(function () {
      return window.html2pdf().set({ margin: [12, 10, 12, 10], image: { type: 'jpeg', quality: 0.95 },
        html2canvas: { scale: 2, useCORS: true, scrollX: 0, scrollY: 0 }, jsPDF: { unit: 'mm', format: 'a4' }, pagebreak: { mode: ['avoid-all'] } })
        .from(boite.firstChild).outputPdf('blob');
    }).then(function (blob) { telecharger(blob, 'Etiquettes plateau de fromages.pdf'); })
      .catch(function () { window.alert('Les étiquettes n’ont pas pu être préparées. Vérifiez votre connexion Internet et réessayez.'); })
      .then(function () { boite.remove(); bouton.disabled = false; bouton.textContent = libelle; });
  }

  document.addEventListener('click', function (ev) {
    var t = ev.target.closest && ev.target.closest('button');
    if (!t) return;
    var d = t.dataset;
    if (d.feOuvrir && etat[d.feOuvrir]) { etat[d.feOuvrir].ouvert = !etat[d.feOuvrir].ouvert; redessiner(d.feOuvrir); return; }
    if (d.fePdf) { pdf(d.fePdf, t); return; }
    if (d.feTout && etat[d.feTout]) {
      etat[d.feTout].produits.forEach(function (x) { x.coche = d.feVal === '1'; });
      redessiner(d.feTout); return;
    }
    if (d.feSuppr != null && d.feCle2) {
      ev.preventDefault();
      var l = lirePerso(); l.splice(Number(d.feSuppr), 1); ecrirePerso(l); redessiner(d.feCle2); return;
    }
    if (d.feAjout) {
      var c = d.feAjout, n = document.getElementById('fe-nom-' + c), la = document.getElementById('fe-lait-' + c), af = document.getElementById('fe-aff-' + c);
      if (!n || !n.value.trim()) { if (n) n.focus(); return; }
      var lp = lirePerso();
      lp.push({ nom: n.value.trim().slice(0, 40), lait: la.value, affinage: af.value.trim().slice(0, 40), coche: true });
      ecrirePerso(lp); redessiner(c);
      var n2 = document.getElementById('fe-nom-' + c); if (n2) n2.focus();
    }
  });
  document.addEventListener('change', function (ev) {
    var cb = ev.target.closest && ev.target.closest('input[data-fe-cle]'); if (!cb) return;
    var cle = cb.dataset.feCle, i = cb.dataset.feI, e = etat[cle]; if (!e) return;
    if (i.charAt(0) === 'p') { var lp = lirePerso(), x = lp[Number(i.slice(1))]; if (x) { x.coche = cb.checked; ecrirePerso(lp); } }
    else e.produits[Number(i)].coche = cb.checked;
    var n = nbChoisis(cle), b = document.querySelector('[data-fe-pdf="' + cle + '"]');
    if (b) { b.disabled = !n; b.textContent = 'Télécharger ' + n + ' étiquette' + (n > 1 ? 's' : '') + ' (PDF)'; }
  });

  window.FJP_ETIQ = { carte: carte, produitsDepuis: produitsDepuis, nomEtAffinage: nomEtAffinage };
})();
