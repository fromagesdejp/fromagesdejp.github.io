// Les Fromages Jean-Paul — bon de commande en ligne des gourmets
(function () {
  'use strict';

  var C = window.CONFIG;
  var app = document.getElementById('app');
  var bonjour = document.getElementById('bonjour');

  // ---------- Outils ----------
  var euro = new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR' });
  function prix(n) { return euro.format(Number(n) || 0); }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function stocker(cle, val) { try { if (val == null) localStorage.removeItem(cle); else localStorage.setItem(cle, val); } catch (e) {} }
  function lire(cle) { try { return localStorage.getItem(cle); } catch (e) { return null; } }

  var TZ = 'Europe/Paris';
  function jourLong(d) {
    return new Intl.DateTimeFormat('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', timeZone: TZ }).format(d);
  }
  function heure(d) {
    var p = new Intl.DateTimeFormat('fr-FR', { hour: 'numeric', minute: '2-digit', timeZone: TZ, hourCycle: 'h23' }).formatToParts(d);
    var h = '', m = '';
    p.forEach(function (x) { if (x.type === 'hour') h = x.value; if (x.type === 'minute') m = x.value; });
    return Number(h) + ' h' + (m && m !== '00' ? ' ' + m : '');
  }
  function dateSimple(iso) { return iso ? jourLong(new Date(iso + 'T12:00:00Z')) : ''; }
  function resteAvant(d) {
    var ms = d - new Date();
    if (ms <= 0) return 'C’est terminé';
    var h = Math.floor(ms / 3600000);
    if (h < 1) return 'Il reste moins d’une heure';
    if (h < 24) return 'Il reste ' + h + ' h';
    var j = Math.floor(h / 24);
    return 'Il reste ' + j + ' jour' + (j > 1 ? 's' : '');
  }
  function poids(g) { return g >= 1000 ? (g / 1000).toLocaleString('fr-FR', { maximumFractionDigits: 1 }) + ' kg' : g + ' g'; }
  function poidsPrecis(g) { return g >= 1000 ? (g / 1000).toLocaleString('fr-FR', { maximumFractionDigits: 3 }) + ' kg' : g + ' g'; }
  var PICTOS = { vache: 'vache', chevre: 'chevre', brebis: 'brebis', porc: 'porc', melange: 'vache', aucun: 'plat' };

  // ---------- Fermes ----------
  // Les produits viennent de plusieurs fermes : le bon les présente ferme par ferme.
  function fermesListe() { return (data && data.fermes) || []; }
  function nomFerme(id) { var f = fermesListe().filter(function (x) { return x.id === id; })[0]; return f ? f.nom : ''; }
  // Rubriques de chaque ferme : [{ ferme, categories: [{ nom, produits }] }], dans l'ordre des fermes
  function parFerme(categories) {
    var fs = fermesListe().slice(), res = [];
    var connues = {}; fs.forEach(function (f) { connues[f.id] = true; });
    (categories || []).forEach(function (cat) { cat.produits.forEach(function (pr) { if (!connues[pr.ferme_id]) { connues[pr.ferme_id] = true; fs.push({ id: pr.ferme_id, nom: '' }); } }); });
    fs.forEach(function (f) {
      var cats = [];
      (categories || []).forEach(function (cat) {
        var ps = cat.produits.filter(function (pr) { return pr.ferme_id === f.id; });
        if (ps.length) cats.push(Object.assign({}, cat, { produits: ps }));
      });
      if (cats.length) res.push({ ferme: f, categories: cats });
    });
    return res;
  }
  // Lignes d'une commande regroupées par ferme (titre de ferme seulement s'il y en a plusieurs)
  function lignesParFerme(lignes, fermeDe) {
    var groupes = [], vu = {};
    lignes.forEach(function (l) {
      var id = fermeDe(l);
      if (!vu[id]) { vu[id] = { id: id, lignes: [] }; groupes.push(vu[id]); }
      vu[id].lignes.push(l);
    });
    var ordre = {}; fermesListe().forEach(function (f, i) { ordre[f.id] = i; });
    groupes.sort(function (a, b) { return (ordre[a.id] == null ? 99 : ordre[a.id]) - (ordre[b.id] == null ? 99 : ordre[b.id]); });
    return groupes;
  }
  function titreFermeRecap(id, plusieurs) {
    return plusieurs && nomFerme(id) ? '<div class="recap-ferme">' + esc(nomFerme(id)) + '</div>' : '';
  }

  // ---------- Appels à la base ----------
  // Bon ouvert dans l'appli de JP : on appelle la base en tant qu'admin connecté
  // (l'admin peut alors commander ou modifier même après la clôture).
  function jetonAdmin() {
    try {
      var P = window.parent;
      if (P && P !== window && P.FJP && P.FJP.jetonAdmin) return P.FJP.jetonAdmin().catch(function () { return null; });
    } catch (e) {}
    return Promise.resolve(null);
  }
  function rpc(nom, params) {
    return jetonAdmin().then(function (jt) {
      var h = { 'apikey': C.supabaseKey, 'Content-Type': 'application/json' };
      if (jt) h.Authorization = 'Bearer ' + jt;
      return fetch(C.supabaseUrl + '/rest/v1/rpc/' + nom, { method: 'POST', headers: h, body: JSON.stringify(params) });
    }).then(function (r) {
      return r.json().then(function (j) {
        if (!r.ok) throw new Error((j && j.message) || 'Erreur ' + r.status);
        return j;
      });
    });
  }

  // ---------- État ----------
  var jeton = null;
  var data = null;          // réponse de bon_de_commande
  var dernieres = [];       // dernières commandes closes (une par ferme) : pesée, montant à payer
  var campagneVoulue = null; // campagne (ferme) choisie par le gourmet, ou donnée par le lien du mail (&c=)
  var qte = {};             // portion_id -> quantité
  var point = null;         // point de livraison choisi
  var commentaire = '';
  var vue = 'bon';          // 'bon' | 'confirmation'
  var alerte = null;        // { type, html }
  var envoiEnCours = false;
  var portionsParId = {};
  var grandsOuverts = {};   // offre_id -> grands morceaux dépliés
  var INV = false;          // lien d'invité (?i=…) : on commande sur la commande d'un gourmet
  var dcCourante = null;    // commande ouverte du gourmet, pour le partage

  // Lien personnel : dans l'adresse (?k=…), sinon mémorisé sur cet appareil
  (function () {
    var p = new URLSearchParams(location.search);
    var k = p.get('k');
    // ?appli=1 : bon ouvert depuis l'appli de JP (on ne le mémorise pas sur l'appareil)
    var dansAppli = p.has('appli');
    if (dansAppli) document.documentElement.classList.add('dans-appli');
    if (p.get('c')) campagneVoulue = Number(p.get('c')) || null;
    var i = p.get('i');
    if (i) { jeton = i; INV = true; if (!dansAppli) stocker('fjp_invite', i); }
    else if (k) { jeton = k; if (!dansAppli) stocker('fjp_lien', k); }
    else { jeton = lire('fjp_lien'); if (!jeton && lire('fjp_invite')) { jeton = lire('fjp_invite'); INV = true; } }
    if (INV) document.documentElement.classList.add('mode-invite');
  })();

  // mode : undefined = chargement normal, 'apres' = après validation, 'garder' = garder la saisie en cours
  function charger(mode) {
    if (!jeton) { afficherSansLien(); return; }
    return Promise.all([
      rpc(INV ? 'bon_invite' : 'bon_de_commande', { p_jeton: jeton, p_campagne_id: campagneVoulue }),
      INV ? Promise.resolve([]) : rpc('dernieres_commandes', { p_jeton: jeton }).catch(function () {
        return rpc('derniere_commande', { p_jeton: jeton }).then(function (x) { return x ? [x] : []; }).catch(function () { return []; });
      })
    ]).then(function (res) {
      var d = res[0];
      data = d; dernieres = res[1] || [];
      if (d.campagne) campagneVoulue = d.campagne.id;
      if (d.erreur === 'lien_invalide') { stocker(INV ? 'fjp_invite' : 'fjp_lien', null); afficherLienInvalide(); return; }
      bonjour.textContent = 'Bonjour ' + d.gourmet.prenom;
      portionsParId = {};
      (d.categories || []).forEach(function (cat) {
        cat.produits.forEach(function (pr) {
          pr.portions.forEach(function (po) { portionsParId[po.id] = { portion: po, produit: pr }; });
        });
      });
      if (!d.campagne) { afficherFermee(); return; }
      if (mode === 'apres') {
        vue = 'confirmation';
      } else if (mode === 'garder') {
        vue = 'bon';
      } else {
        qte = {};
        if (d.commande) {
          d.commande.lignes.forEach(function (l) { var q = qteHote(l); if (!l.retiree && q > 0) qte[l.portion_id] = q; });
          point = INV ? d.invite.point_id : d.commande.point_id;
          commentaire = d.commande.commentaire || '';
          vue = 'confirmation';
        } else {
          var memo = Number(lire('fjp_point'));
          point = INV ? d.invite.point_id : (d.points.some(function (p) { return p.id === memo; }) ? memo : (d.points.length === 1 ? d.points[0].id : null));
          vue = 'bon';
        }
      }
      afficher();
    }).catch(function () {
      app.innerHTML = '<div class="carte"><h1>Oups…</h1><p>Le bon de commande n’a pas pu être chargé. Vérifiez votre connexion Internet, puis réessayez.</p>' +
        '<button class="bouton" type="button" id="reessayer">Réessayer</button></div>';
      document.getElementById('reessayer').onclick = function () { charger(); };
    });
  }

  // ---------- Écrans simples ----------
  function afficherSansLien() {
    app.innerHTML = '<div class="carte"><h1>Bienvenue !</h1>' +
      '<p>Pour commander, ouvrez le lien personnel que Jean-Paul vous a envoyé par mail.</p>' +
      '<p>Vous ne le retrouvez pas ? Demandez-le à Jean-Paul, il vous le renverra.</p></div>';
  }
  function afficherLienInvalide() {
    app.innerHTML = '<div class="carte"><h1>Ce lien ne fonctionne plus</h1>' +
      '<p>Votre lien a peut-être été remplacé par un nouveau. Utilisez le dernier lien reçu par mail, ou demandez-en un à Jean-Paul.</p></div>';
  }
  function afficherFermee() {
    var d = data;
    if (INV) { afficherFermeeInvite(); return; }
    var h = carteVirementUnique() + dernieres.map(carteDerniere).join('');
    h += '<div class="carte"><h1' + (dernieres.length ? ' style="font-size:19px"' : '') + '>Pas de commande en cours</h1>';
    if (d.prochaine_commande) h += '<p>Prochaine commande prévue : <b>' + esc(dateSimple(d.prochaine_commande)) + '</b>. Vous recevrez un mail à l’ouverture.</p>';
    else h += '<p>Vous recevrez un mail dès que la prochaine commande sera ouverte.</p>';
    h += '</div>';
    var hist = (d.historique || []).filter(function (x) { return !dernieres.some(function (y) { return y.reference === x.reference; }); });
    if (hist.length) {
      h += '<div class="carte"><h1 style="font-size:19px">Mes commandes</h1><ul class="historique">';
      hist.forEach(function (x) {
        h += '<li>' + esc(x.campagne) + (x.ferme && fermesListe().length > 1 ? ' <small style="color:var(--texte-doux)">(' + esc(x.ferme) + ')</small>' : '') + ' : <b>' + prix(x.montant) + '</b>' + (x.paye ? ' — payée' : '') + '</li>';
      });
      h += '</ul></div>';
    }
    app.innerHTML = h;
  }

  // Solde hors appli noté par Jean-Paul (ajout ou déduction sur la facture)
  function ligneAjustement(x) {
    var a = Number(x && x.ajustement) || 0;
    if (!a) return '';
    return '<div class="recap-ligne ajust"><span>' + (a > 0 ? 'Ajout' : 'Déduction') + (x.ajustement_motif ? ' : ' + esc(x.ajustement_motif) : '') +
      '<small style="display:block;font-size:13px;color:var(--texte-doux)">' + (a > 0 ? 'Somme due à Jean-Paul, en dehors des fromages' : 'Somme que Jean-Paul vous doit, déduite') + '</small></span><b>' + (a > 0 ? '+ ' : '− ') + prix(Math.abs(a)) + '</b></div>';
  }

  // ---------- Étiquettes du plateau de fromages (PDF à imprimer) ----------
  var etiq = {};   // clé -> { ouvert, produits: [{nom, lait, coche}] }
  var LAITS_ETIQ = { vache: 1, chevre: 1, brebis: 1 };
  // Nom à imprimer et affinage : « Comté 10/15 mois » → Comté / Affiné 10 à 15 mois ;
  // « Saint-Nectaire fermier, 4 semaines · entier » → Affiné 4 semaines ; description « Plus de 8 mois d'affinage »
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
  function produitsEtiq(lignes) {
    var vus = {}, l = [];
    (lignes || []).forEach(function (x) {
      if (x.retiree) return;
      var na = nomEtAffinage(x);
      if (!na.nom || vus[na.nom]) return;
      vus[na.nom] = 1;
      // Fromages cochés d'office ; charcuterie et plats décochés
      l.push({ nom: na.nom, affinage: na.affinage, lait: x.lait, coche: !!LAITS_ETIQ[x.lait] });
    });
    return l;
  }
  function carteEtiquettes(cle, lignes) {
    var e = etiq[cle];
    if (!e) e = etiq[cle] = { ouvert: false, produits: produitsEtiq(lignes) };
    if (!e.produits.length) return '';
    var h = '<section class="carte etiq"><button type="button" class="etiq-titre" data-etiq-ouvrir="' + esc(cle) + '" aria-expanded="' + e.ouvert + '">' +
      '<span>Étiquettes pour le plateau de fromages</span><span aria-hidden="true">' + (e.ouvert ? '−' : '+') + '</span></button>';
    if (e.ouvert) {
      h += '<p class="pt-aide">Choisissez les produits, puis téléchargez la feuille A4 à imprimer (à 100 %). Chaque fromage a deux étiquettes identiques : découpez-les sur les tirets et collez-les dos à dos sur un pic, une devant, une derrière.</p><div class="etiq-liste">';
      e.produits.forEach(function (x, i) {
        h += '<label class="etiq-choix"><input type="checkbox" data-etiq-cle="' + esc(cle) + '" data-etiq-i="' + i + '"' + (x.coche ? ' checked' : '') + '>' +
          (PICTOS[x.lait] ? '<img src="images/lait-' + PICTOS[x.lait] + '.png" alt="" width="26" height="26">' : '') + '<span>' + esc(x.nom) + (x.affinage ? '<small>' + esc(x.affinage) + '</small>' : '') + '</span></label>';
      });
      var n = e.produits.filter(function (x) { return x.coche; }).length;
      h += '</div><button type="button" class="bouton" data-etiq-pdf="' + esc(cle) + '"' + (n ? '' : ' disabled') + '>Télécharger ' + n + ' étiquette' + (n > 1 ? 's' : '') + ' (PDF)</button>';
    }
    return h + '</section>';
  }
  function faceEtiq(x) {
    var img = PICTOS[x.lait] ? '<img src="images/lait-' + PICTOS[x.lait] + '.png" alt="" style="width:30px;height:30px;border-radius:8px">' : '';
    return '<div style="display:flex;flex-direction:column;align-items:center;justify-content:center;gap:4px;padding:8px 10px;text-align:center">' + img +
      '<div style="font-family:Georgia,\'Times New Roman\',serif;font-weight:700;font-size:16px;line-height:1.12;color:#2B2118">' + esc(x.nom) + '</div>' +
      (x.affinage ? '<div style="font-family:Georgia,serif;font-style:italic;font-size:13px;color:#5C4A38">' + esc(x.affinage) + '</div>' : '') + '</div>';
  }
  function telechargerEtiquettes(bouton) {
    var e = etiq[bouton.dataset.etiqPdf]; if (!e) return;
    var choisis = e.produits.filter(function (x) { return x.coche; }); if (!choisis.length) return;
    // Deux étiquettes identiques par fromage (devant / derrière), séparées par un espace blanc, coins arrondis
    var h = '<div style="width:718px;background:#fff;display:grid;grid-template-columns:repeat(2,332px);column-gap:26px;row-gap:22px;justify-content:center;padding-top:4px">';
    choisis.forEach(function (x) {
      // Pointillé de découpe autour de la paire devant / derrière ; chaque étiquette a un fin contour plein
      var et = '<div style="display:flex;align-items:center;justify-content:center;width:156px;height:112px;box-sizing:border-box;border:1px solid #D9CFBF;border-radius:12px;background:#FFFDF7">' + faceEtiq(x) + '</div>';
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
    }).then(function (blob) { telechargerBlob(blob, 'Etiquettes plateau de fromages.pdf'); })
      .catch(function () { window.alert('Les étiquettes n’ont pas pu être préparées. Vérifiez votre connexion Internet et réessayez.'); })
      .then(function () { boite.remove(); bouton.disabled = false; bouton.textContent = libelle; });
  }

  // ---------- Liens d'invités ----------
  // Noms des invités du gourmet (leurs articles sont sur sa commande, à leur nom)
  function nomsInvites() { return ((data && data.invites) || []).map(function (x) { return x.nom; }); }
  // Quantité d'une ligne qui revient au gourmet lui-même (sans les articles de ses invités)
  function qteHote(l) {
    if (INV) return l.quantite;
    var n = nomsInvites();
    return l.quantite - (l.pour || []).filter(function (x) { return x && n.indexOf(x) >= 0; }).length;
  }
  function lienInvite(j) { return location.href.split('?')[0].split('#')[0] + '?i=' + encodeURIComponent(j); }
  function bandeauInvite() {
    if (!INV || !data.invite) return '';
    var v = data.invite;
    return '<div class="bandeau info" role="note">Vous commandez avec <b>' + esc(v.hote) + '</b> : vos fromages s’ajoutent à sa commande, à votre nom, et c’est lui qui les récupère. ' +
      'Après la pesée, vous recevrez le montant exact à régler <b>à ' + esc(v.hote) + '</b> (pas à Jean-Paul).</div>';
  }
  // Carte « Mes invités » du gourmet : liens personnels, IBAN pour leurs factures
  function carteInvites() {
    if (INV || !data || !data.invites) return '';
    var l = data.invites, ib = data.iban_partage || {};
    var h = '<section class="carte invites"><h2>Commander avec des invités</h2>' +
      '<p class="pt-aide">Chaque invité reçoit un lien pour choisir ses fromages jusqu’à la fin de la commande. Ses articles s’ajoutent à votre commande, à son nom. ' +
      'C’est toujours vous qui payez Jean-Paul ; après la pesée, l’invité reçoit par mail sa facture avec le virement à vous faire (sans e-mail : téléchargez son récap plus bas).</p>';
    l.forEach(function (x) {
      h += '<div class="inv-ligne"><div><b>' + esc(x.nom) + '</b><small>' + esc(x.email || 'sans e-mail : pas de facture automatique') + '</small></div>' +
        '<div class="inv-btns"><button type="button" class="petit-bouton" data-inv-copier="' + esc(x.jeton) + '">Copier le lien</button>' +
        (navigator.share ? '<button type="button" class="petit-bouton" data-inv-envoyer="' + esc(x.jeton) + '" data-inv-nom="' + esc(x.nom) + '">Envoyer…</button>' : '') +
        '<a class="petit-bouton" href="' + esc(lienInvite(x.jeton)) + '" target="_blank" rel="noopener">Ouvrir son bon</a>' +
        '<button type="button" class="petit-bouton discret" data-inv-retirer="' + esc(x.nom) + '">Retirer</button></div></div>';
    });
    h += '<div class="inv-ajout"><input type="text" maxlength="40" id="inv-nom" placeholder="Prénom ou nom de l’invité" aria-label="Nom de l’invité">' +
      '<input type="email" id="inv-email" placeholder="E-mail (facultatif)" aria-label="E-mail de l’invité (facultatif)">' +
      '<button type="button" class="petit-bouton" id="inv-creer">+ Créer son lien</button></div>' +
      '<details class="inv-iban"' + (ib.iban ? '' : ' open') + '><summary>Mes coordonnées pour le virement des invités</summary>' +
      '<label>Titulaire du compte<input type="text" id="inv-titulaire" maxlength="80" value="' + esc(ib.titulaire || '') + '" placeholder="' + esc(((data.gourmet.prenom || '') + ' ' + (data.gourmet.nom || '')).trim()) + '"></label>' +
      '<label>IBAN<input type="text" id="inv-iban" maxlength="40" value="' + esc(ib.iban || '') + '" placeholder="FR76 …" autocomplete="off"></label>' +
      '<button type="button" class="petit-bouton" id="inv-iban-ok">Enregistrer</button></details></section>';
    return h;
  }
  // Lien d'invité, commande close : récapitulatif et facture
  function afficherFermeeInvite() {
    var d = data, v = d.invite || {}, h = '';
    (d.recap || []).forEach(function (r) {
      h += '<section class="carte"><h1 style="font-size:20px">Mes fromages « ' + esc(r.campagne) + ' »</h1>' +
        '<p style="margin:-4px 0 10px;color:var(--texte-doux)">Avec la commande de ' + esc(v.hote) + '</p>';
      if (!r.prete) h += '<div class="bandeau info" style="margin:0 0 12px">Jean-Paul pèse les fromages à la coupe. Vous recevrez par mail le montant exact à régler à ' + esc(v.hote) + '.</div>';
      r.lignes.forEach(function (l) {
        var det = (l.morceaux || []).filter(function (m) { return r.prete && (m.poids || l.quantite > 1); }).map(function (m, i) {
          return (l.quantite > 1 ? 'morceau ' + (i + 1) + ' : ' : 'pesé : ') + (m.poids ? poidsPrecis(m.poids) + ' · ' : '') + prix(m.prix);
        }).join('<br>');
        h += '<div class="recap-ligne"><span>' + l.quantite + ' × ' + esc(l.nom) + (det ? '<small style="display:block;font-size:13px;color:var(--texte-doux)">' + det + '</small>' : '') + '</span><b>' + prix(l.prix) + '</b></div>';
      });
      h += '<div class="recap-total"><span>' + (r.prete ? 'Montant à payer' : 'Montant estimé') + '</span><b>' + prix(r.montant) + '</b></div>';
      if (r.prete) h += '<p style="margin:4px 0 0;font-size:13px;color:var(--texte-doux)">Prix au poids réel, livraison comprise.</p>';
      if (r.point) h += '<p style="margin-top:10px;font-size:14px;color:var(--texte-doux)">Livraison ' + esc(dateSimple(r.point.date_livraison)) + ' · ' + esc([r.point.ville, r.point.lieu, r.point.heure].filter(Boolean).join(', ')) + ' (récupéré par ' + esc(v.hote) + ')</p>';
      h += '</section>';
      if (r.prete) {
        var lib = 'Fromages ' + v.nom;
        h += '<section class="carte virement"><h2 style="color:#B71C1C">Merci d’envoyer votre virement de ' + esc(prix(r.montant)) + ' à ' + esc(v.hote) + '</h2>' +
          '<div class="etiq">Titulaire</div><div class="val">' + esc(v.titulaire || v.hote) + '</div>' +
          (v.iban ? '<div class="etiq">IBAN</div><div class="val">' + esc(v.iban) + '</div>' : '') +
          '<div class="etiq">À écrire dans le libellé du virement</div><div class="ref"><div class="val">' + esc(lib) + '</div>' +
          '<button type="button" class="petit-bouton" data-copier="' + esc(lib) + '">Copier</button></div></section>';
      }
    });
    h += '<div class="carte"><h1' + ((d.recap || []).length ? ' style="font-size:19px"' : '') + '>Pas de commande ouverte</h1><p>' +
      (d.prochaine_commande ? 'Prochaine commande prévue : <b>' + esc(dateSimple(d.prochaine_commande)) + '</b>. ' : '') +
      'Ce lien restera valable : ' + esc(v.hote || '') + ' vous préviendra à la prochaine commande.</p></div>';
    app.innerHTML = h;
  }

  // ---------- Partage d'une commande entre plusieurs personnes (essai) ----------
  // Chaque unité (morceau pesé ou pièce) est attribuée à une personne ; « Moi » par défaut.
  function nomsPartage(dc) {
    var noms = [];
    try { noms = JSON.parse(lire('fjp_noms_' + dc.reference) || '[]'); } catch (e) { noms = []; }
    dc.lignes.forEach(function (l) { (l.pour || []).forEach(function (n) { if (n && noms.indexOf(n) < 0) noms.push(n); }); });
    nomsInvites().forEach(function (n) { if (noms.indexOf(n) < 0) noms.push(n); });
    return noms;
  }
  function unitesPartage(dc) {
    var u = [];
    dc.lignes.forEach(function (l) {
      if (l.retiree || !l.unites) return;
      l.unites.forEach(function (p, i) {
        var detail = l.quantite > 1 ? 'morceau ' + (i + 1) : '';
        if (dc.prete && l.poids_reels && l.poids_reels[i]) detail = (detail ? detail + ', ' : '') + poidsPrecis(l.poids_reels[i]);
        u.push({ l: l, i: i, prix: Number(p), pour: (l.pour && l.pour[i]) || '', nom: l.nom, detail: detail, lait: l.lait });
      });
    });
    return u;
  }
  function cartePartage(dc) {
    var noms = nomsPartage(dc), unites = unitesPartage(dc);
    if (!unites.length) return '';
    var ref = esc(dc.reference);
    var h = '<section class="carte partage" data-partage="' + ref + '"><h2>Partager entre plusieurs personnes</h2>' +
      '<p class="pt-aide">Indiquez à qui va chaque fromage : le site calcule ce que chacun vous doit. ' +
      (dc.prete ? '' : 'Les prix sont estimés jusqu’à la pesée. ') + 'Rien ne change pour Jean-Paul : c’est toujours vous qui le payez.</p>' +
      '<div class="pt-ajout"><input type="text" maxlength="40" placeholder="Prénom (ex. Marie)" aria-label="Prénom de la personne à ajouter" data-pt-nom="' + ref + '">' +
      '<button type="button" class="petit-bouton" data-pt-ajouter="' + ref + '">+ Ajouter une personne</button></div>';
    if (noms.length) {
      h += '<p class="pt-noms">' + ['Moi'].concat(noms).map(function (n) { return '<span>' + esc(n) + '</span>'; }).join('') + '</p>';
    }
    h += '<div class="pt-liste">';
    var invs = nomsInvites();
    unites.forEach(function (u) {
      if (u.pour && invs.indexOf(u.pour) >= 0) {
        h += '<div class="pt-ligne"><span>' + esc(u.nom) + (u.detail ? '<small>' + esc(u.detail) + '</small>' : '') + '</span>' +
          '<b>' + prix(u.prix) + '</b><span class="pt-invite">Choisi par ' + esc(u.pour) + ' (son lien)</span></div>';
        return;
      }
      h += '<div class="pt-ligne"><span>' + esc(u.nom) + (u.detail ? '<small>' + esc(u.detail) + '</small>' : '') + '</span>' +
        '<b>' + prix(u.prix) + '</b>' +
        '<select data-pt-ligne="' + u.l.id + '" data-pt-i="' + u.i + '" data-pt-ref="' + ref + '" aria-label="Pour qui : ' + esc(u.nom) + (u.detail ? ', ' + esc(u.detail) : '') + '"' + (noms.length ? '' : ' disabled') + '>' +
        ['Moi'].concat(noms).map(function (n) { var v = n === 'Moi' ? '' : n; return '<option value="' + esc(v) + '"' + (u.pour === v ? ' selected' : '') + '>' + esc(n) + '</option>'; }).join('') +
        '</select></div>';
    });
    h += '</div>';
    // Sous-totaux
    var tot = {}, detail = {};
    unites.forEach(function (u) {
      var k = u.pour || 'Moi';
      tot[k] = (tot[k] || 0) + u.prix;
      (detail[k] = detail[k] || []).push(u.nom.replace(/,.*$/, '') + (u.detail ? ' (' + u.detail + ')' : ''));
    });
    var qui = ['Moi'].concat(noms).filter(function (n) { return tot[n]; });
    h += '<h3 class="pt-titre">Ce que chacun vous doit</h3>';
    qui.forEach(function (n) {
      h += '<div class="pt-sous-total"><div><b>' + esc(n) + '</b><small>' + esc(detail[n].join(' · ')) + '</small></div><b>' + prix(Math.round(tot[n] * 100) / 100) + '</b>' +
        '<div class="pt-recap-btns"><button type="button" class="petit-bouton" data-pt-pdf="' + ref + '" data-pt-qui="' + esc(n) + '">⬇ Télécharger le récap</button>' +
        (peutPartagerFichier() ? '<button type="button" class="petit-bouton" data-pt-pdf="' + ref + '" data-pt-qui="' + esc(n) + '" data-pt-envoyer="1">Envoyer…</button>' : '') +
        '</div></div>';
    });
    if (!noms.length) h += '<p class="pt-aide" style="margin-top:6px">Ajoutez d’abord une personne, puis choisissez à qui va chaque fromage.</p>';
    h += '</section>';
    return h;
  }
  // Récapitulatif d'une personne en PDF (à transférer) : produits, logos animaux, poids, prix, total
  function peutPartagerFichier() {
    try { return !!(navigator.canShare && window.File && navigator.canShare({ files: [new File(['x'], 'x.pdf', { type: 'application/pdf' })] })); } catch (e) { return false; }
  }
  function htmlRecapPersonne(dc, qui) {
    var us = unitesPartage(dc).filter(function (u) { return (u.pour || 'Moi') === qui; });
    var total = Math.round(us.reduce(function (a, u) { return a + u.prix; }, 0) * 100) / 100;
    var h = '<div style="font-family:Nunito,Arial,sans-serif;color:#12313F;width:640px;padding:28px;background:#fff">' +
      '<div style="display:flex;align-items:center;gap:14px;border-bottom:3px solid #F5A623;padding-bottom:12px">' +
      '<img src="images/logo.png" style="width:56px;height:56px"><div><div style="font-size:24px;font-weight:800;color:#0B6E78">Les Fromages Jean-Paul</div>' +
      '<div style="font-size:15px">' + esc(dc.campagne) + (dc.ferme ? ' · ' + esc(dc.ferme) : '') + '</div></div></div>' +
      '<div style="font-size:22px;font-weight:800;margin:18px 0 4px">Pour ' + esc(qui) + '</div>' +
      (dc.point && dc.point.date_livraison ? '<div style="font-size:14px;color:#3D5560;margin-bottom:10px">Livraison ' + esc(dateSimple(dc.point.date_livraison)) + '</div>' : '');
    us.forEach(function (u) {
      var img = PICTOS[u.lait] ? 'images/lait-' + PICTOS[u.lait] + '.png' : '';
      h += '<div style="display:flex;align-items:center;gap:12px;border-bottom:1px solid #E2E8EA;padding:10px 0;page-break-inside:avoid">' +
        (img ? '<img src="' + img + '" style="width:44px;height:44px;border-radius:10px;background:#E3F4F5;flex:none">' : '<div style="width:44px;flex:none"></div>') +
        '<div style="flex-grow:1"><div style="font-weight:800;font-size:16px">' + esc(u.nom.replace(/,.*$/, '')) + '</div>' +
        (u.detail ? '<div style="font-size:13px;color:#3D5560">' + esc(u.detail) + '</div>' : '') + '</div>' +
        '<div style="font-weight:800;font-size:16px;white-space:nowrap">' + esc(prix(u.prix)) + '</div></div>';
    });
    h += '<div style="display:flex;justify-content:space-between;align-items:center;margin-top:14px;padding:12px 16px;background:#FDF0D5;border-radius:12px;font-size:20px;font-weight:800">' +
      '<span>Total</span><span>' + esc(prix(total)) + '</span></div>' +
      '<p style="font-size:12px;color:#3D5560;margin-top:12px">' + (dc.prete ? 'Prix au poids réel, livraison comprise.' : 'Prix estimés : le montant exact sera connu à la pesée.') + '</p>';
    var g = data && data.gourmet, invite = g ? [g.prenom, g.nom].filter(Boolean).map(function (x) {
      return String(x).toLowerCase().replace(/(^|[\s-])(\p{L})/gu, function (m, a, b) { return a + b.toUpperCase(); });
    }).join(' ') : '';
    if (qui !== 'Moi' && invite) h += '<p style="font-size:17px;font-weight:800;color:#C62828;margin-top:16px">Merci d’envoyer votre virement à ' + esc(invite) + '.</p>';
    h += '</div>';
    return h;
  }
  function recapPersonne(bouton) {
    var dc = dcParRef(bouton.dataset.ptPdf), qui = bouton.dataset.ptQui, envoyer = !!bouton.dataset.ptEnvoyer;
    if (!dc) return;
    var libelle = bouton.textContent;
    bouton.disabled = true; bouton.textContent = 'Préparation…';
    var boite = document.createElement('div');
    boite.style.cssText = 'position:fixed;left:-10000px;top:0';
    boite.innerHTML = htmlRecapPersonne(dc, qui);
    document.body.appendChild(boite);
    var nomFichier = 'Fromages - ' + qui.replace(/[^\p{L}\p{N} ._-]/gu, '').trim() + '.pdf';
    chargerOutilPdf().then(function () {
      return window.html2pdf().set({ margin: 8, image: { type: 'jpeg', quality: 0.92 },
        html2canvas: { scale: 2, useCORS: true, scrollX: 0, scrollY: 0 }, jsPDF: { unit: 'mm', format: 'a4' }, pagebreak: { mode: ['css', 'legacy'] } })
        .from(boite.firstChild).outputPdf('blob');
    }).then(function (blob) {
      if (envoyer) {
        var f = new File([blob], nomFichier, { type: 'application/pdf' });
        return navigator.share({ files: [f], title: nomFichier }).catch(function (err) {
          if (err && err.name === 'AbortError') return;
          telechargerBlob(blob, nomFichier);
        });
      }
      telechargerBlob(blob, nomFichier);
    }).catch(function () {
      window.alert('Le récapitulatif n’a pas pu être préparé. Vérifiez votre connexion Internet et réessayez.');
    }).then(function () { boite.remove(); bouton.disabled = false; bouton.textContent = libelle; });
  }
  function telechargerBlob(blob, nom) {
    var a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = nom;
    document.body.appendChild(a); a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 10000);
  }
  function dcParRef(ref) { return dernieres.filter(function (x) { return x.reference === ref; })[0] || (dcCourante && dcCourante.reference === ref ? dcCourante : null); }
  function redessinerPartage() { var y = window.scrollY; if (data && data.campagne) afficher(); else afficherFermee(); window.scrollTo(0, y); }

  // Plusieurs commandes validées et non payées (une par ferme) : tout payer en un seul virement
  function aPayerEnsemble() { return dernieres.filter(function (x) { return x.prete && !x.paye; }); }
  function referenceUnique(l) {
    // « FROM 010 LAVEAU » + « FROM 009 LAVEAU » → « FROM 009+010 LAVEAU »
    var nums = [], nom = '';
    l.forEach(function (x) { var m = /^FROM\s+(\d+)\s*(.*)$/.exec(x.reference || ''); if (m) { nums.push(m[1]); nom = nom || m[2]; } });
    if (nums.length !== l.length) return l.map(function (x) { return x.reference; }).join(' + ');
    return 'FROM ' + nums.sort().join('+') + (nom ? ' ' + nom : '');
  }
  function carteVirementUnique() {
    var l = aPayerEnsemble();
    if (l.length < 2) return '';
    var r = (data && data.reglages) || {}, ref = referenceUnique(l);
    var total = l.reduce(function (a, x) { return a + Number(x.montant); }, 0);
    var h = '<section class="carte virement"><h2>Tout payer en un seul virement</h2>' +
      '<p style="margin:0 0 8px">Vos ' + l.length + ' commandes sont arrivées. Vous pouvez les régler ensemble :</p>';
    l.forEach(function (x) { h += '<div class="recap-ligne"><span>' + esc(x.ferme || x.campagne) + '</span><b>' + prix(x.montant) + '</b></div>'; });
    h += '<div class="recap-total"><span>Total à virer</span><b>' + prix(total) + '</b></div>';
    if (r.iban) {
      if (r.titulaire) h += '<div class="etiq">Titulaire</div><div class="val">' + esc(r.titulaire) + '</div>';
      h += '<div class="etiq">IBAN</div><div class="val">' + esc(r.iban) + '</div>';
    }
    h += '<div class="etiq">À écrire dans le libellé du virement</div><div class="ref"><div class="val">' + esc(ref) + '</div>' +
      '<button type="button" class="petit-bouton" data-copier="' + esc(ref) + '">Copier</button></div>' +
      '<p style="font-size:13px;color:var(--texte-doux);margin:8px 0 0">Ou payez chaque commande séparément, comme indiqué plus bas.</p></section>';
    return h;
  }

  // Commande d'une campagne close : en attente de pesée, puis montant exact à payer
  function carteDerniere(dc) {
    var h = '<section class="carte"><h1 style="font-size:20px">Ma commande « ' + esc(dc.campagne) + ' »</h1>' +
      (dc.ferme && fermesListe().length > 1 ? '<p style="margin:-4px 0 10px;color:var(--texte-doux);font-weight:700">' + esc(dc.ferme) + '</p>' : '');
    if (!dc.prete) {
      h += '<div class="bandeau info" style="margin:0 0 12px">Jean-Paul prépare votre commande et pèse les fromages à la coupe. Vous recevrez par mail le montant exact à payer : rien à régler pour l’instant.</div>';
    }
    var gpes = lignesParFerme(dc.lignes, function (l) { return l.ferme_id; });
    gpes.forEach(function (gp) {
      h += titreFermeRecap(gp.id, gpes.length > 1);
      gp.lignes.forEach(function (l) {
        var pese = dc.prete && l.poids_reels && l.poids_reels.length;
        h += '<div class="recap-ligne' + (l.retiree ? ' retiree' : '') + '"><span>' + l.quantite + ' × ' + esc(l.nom) +
          (dc.prete && l.prix_morceaux && l.prix_morceaux.length > 1
            ? '<small style="display:block;font-size:13px;color:var(--texte-doux)">' + esc(l.prix_morceaux.map(function (m, i) {
                return (l.poids_reels && l.poids_reels[i] ? poidsPrecis(l.poids_reels[i]) : 'morceau ' + (i + 1)) + ' : ' + prix(m);
              }).join(' · ')) + '</small>'
            : (pese ? '<small style="display:block;font-size:13px;color:var(--texte-doux)">pesé : ' + esc(l.poids_reels.map(poidsPrecis).join(' + ')) + '</small>' : '')) +
          '</span><b>' + prix(dc.prete ? l.prix : l.estime) + '</b></div>';
      });
    });
    h += ligneAjustement(dc);
    h += '<div class="recap-total"><span>' + (dc.prete ? (dc.paye ? 'Montant payé' : 'Montant à payer') : 'Montant estimé') + '</span><b>' + prix(dc.montant) + '</b></div>';
    if (dc.point) {
      h += '<p style="margin-top:10px;font-size:14px;color:var(--texte-doux)">Livraison ' + esc(dateSimple(dc.point.date_livraison)) + ' · ' +
        esc([dc.point.ville, dc.point.lieu, dc.point.heure].filter(Boolean).join(', ')) + '</p>';
    }
    h += '</section>';
    if (dc.partage) h += cartePartage(dc);
    h += carteEtiquettes('d' + dc.reference, dc.lignes);
    if (dc.prete) {
      var r = (data && data.reglages) || {};
      h += '<section class="carte virement"><h2>' + (dc.paye ? 'Paiement reçu, merci !' : 'Pour payer par virement') + '</h2>';
      if (!dc.paye) {
        if (r.iban) {
          if (r.titulaire) h += '<div class="etiq">Titulaire</div><div class="val">' + esc(r.titulaire) + '</div>';
          h += '<div class="etiq">IBAN</div><div class="val">' + esc(r.iban) + '</div>';
        } else {
          h += '<p>Jean-Paul vous indiquera ses coordonnées bancaires.</p>';
        }
        h += '<div class="etiq">À écrire dans le libellé du virement</div><div class="ref"><div class="val">' + esc(dc.reference) + '</div>' +
          '<button type="button" class="petit-bouton" data-copier="' + esc(dc.reference) + '">Copier</button></div>' +
          '';
      }
      h += '</section>';
    }
    return h;
  }

  // Bouton de la liste PDF : avec le nom de la ferme quand il y en a plusieurs (évite les confusions)
  function libellePdf() {
    var c = data && data.campagne;
    return c && c.ferme && fermesListe().length > 1 ? 'Liste des produits — ' + c.ferme + ' (PDF)' : 'Liste des produits (PDF)';
  }

  // ---------- Plusieurs commandes ouvertes (une par ferme) : le gourmet choisit ----------
  function choixCampagnes() {
    var l = (data && data.campagnes_ouvertes) || [];
    if (l.length < 2) return '';
    var h = '<section class="carte choix-ferme"><h2>' + (l.length === 2 ? 'Deux' : l.length) + ' commandes sont ouvertes</h2><p>Chaque ferme a sa commande, sa date de fin et sa livraison. Choisissez :</p>';
    l.forEach(function (x) {
      var choisi = data.campagne && x.id === data.campagne.id;
      h += '<button type="button" class="point" data-campagne="' + x.id + '" aria-pressed="' + choisi + '">' +
        '<span class="rond" aria-hidden="true"></span><span><b>' + esc(x.ferme) + '</b>' +
        '<small style="display:block">' + esc(x.nom) + ' · fin le ' + esc(jourLong(new Date(x.cloture))) + (x.livraison ? ' · livraison ' + esc(dateSimple(x.livraison)) : '') + '</small>' +
        (x.commande ? '<small class="deja">✓ Commandé : ' + esc(prix(x.commande.montant)) + '</small>' : '<small class="pas-encore">Pas encore commandé</small>') +
        '</span></button>';
    });
    return h + '</section>';
  }

  // Bon ouvert par l'admin après la clôture : il commande ou modifie à la place du gourmet
  function bandeauAdmin() {
    var c = data && data.campagne;
    // Bon ouvert dans l'appli de JP : on rappelle toujours à qui est la commande
    if (c && !c.close && !INV && document.documentElement.classList.contains('dans-appli') && data.gourmet) {
      return '<div class="bandeau info" role="note">Commande de <b>' + esc(data.gourmet.prenom + ' ' + (data.gourmet.nom || '')) + '</b></div>';
    }
    if (!c || !c.close) return '';
    return '<div class="bandeau attention" role="note"><b>Campagne clôturée.</b> Les gourmets ne peuvent plus commander : vous seul (admin) pouvez encore ajouter, modifier ou annuler cette commande.' +
      (data.gourmet ? ' Commande de <b>' + esc(data.gourmet.prenom + ' ' + (data.gourmet.nom || '')) + '</b>.' : '') + '</div>';
  }

  // ---------- Calculs ----------
  function total() {
    var t = 0, n = 0;
    Object.keys(qte).forEach(function (id) {
      var q = qte[id] || 0, e = portionsParId[id];
      if (q > 0 && e) { t += q * e.portion.prix; n += q; }
    });
    return { montant: Math.round(t * 100) / 100, articles: n };
  }
  function modifie() {
    var c = data.commande;
    if (!c) return total().articles > 0;
    var avant = {};
    c.lignes.forEach(function (l) { var q = qteHote(l); if (!l.retiree && q > 0) avant[l.portion_id] = q; });
    var ids = Object.keys(Object.assign({}, avant, qte));
    if (ids.some(function (id) { return (avant[id] || 0) !== (qte[id] || 0); })) return true;
    return point !== c.point_id || (commentaire || '') !== (c.commentaire || '');
  }

  // ---------- Bon de commande ----------
  function afficher() {
    if (vue === 'confirmation' && data.commande) { afficherConfirmation(); return; }
    var d = data, c = d.campagne, fin = new Date(c.cloture);
    var h = '';
    // Commande précédente pesée mais pas encore payée : on la rappelle en haut
    h += carteVirementUnique() + dernieres.filter(function (x) { return x.prete && !x.paye; }).map(carteDerniere).join('');
    h += choixCampagnes();
    h += bandeauAdmin();
    h += bandeauInvite();
    h += '<section class="carte"><h1>' + esc(c.nom) + '</h1>';
    if (c.ferme && fermesListe().length > 1) h += '<p class="message" style="font-weight:800;color:var(--canard-fonce,#0B6E78);margin-top:-4px">' + esc(c.ferme) + '</p>';
    if (c.message) h += '<p class="message">' + esc(c.message) + '</p>';
    if (d.reglages && d.reglages.signature) h += '<p class="message">' + esc(d.reglages.signature) + '</p>';
    h += '<button type="button" class="bouton second pdf" data-pdf>' +
      '<svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="margin-right:8px"><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5"/><path d="M12 12v6"/><path d="m9 15 3 3 3-3"/></svg>' +
      '<span>' + esc(libellePdf()) + '</span></button>';
    h += '<div class="dates">' +
      '<div class="date fin"><span class="etiq">Fin de commande</span><b>' + esc(jourLong(fin)) + ', ' + esc(heure(fin)) + '</b><span>' + esc(resteAvant(fin)) + '</span></div>' +
      '<div class="date livr"><span class="etiq">Livraison</span><b>' + esc(dateSimple(c.livraison)) + '</b><span>Merci de respecter l’horaire</span></div>' +
      '</div>';
    if (!d.points.length) {
      h += '<div class="bandeau attention" style="margin:12px 0 0">Le lieu de livraison n’est pas encore indiqué : vous pourrez valider votre commande dès que Jean-Paul l’aura ajouté.</div>';
    }
    if (INV) {
      var ptI = d.points.filter(function (p) { return p.id === point; })[0];
      if (ptI) h += '<p class="message" style="margin-top:12px">Livraison : <b>' + esc(ptI.ville) + '</b>' + (ptI.lieu ? ', ' + esc(ptI.lieu) : '') + ' — récupéré par ' + esc(d.invite.hote) + '.</p>';
    } else if (d.points.length) {
      h += '<div class="points-titre" id="titre-points">Mon point de livraison</div><div role="group" aria-labelledby="titre-points">';
      d.points.forEach(function (p) {
        var detail = [p.lieu, p.heure].filter(Boolean).join(' · ');
        if (p.date_livraison && p.date_livraison !== c.livraison) detail += ' · ' + dateSimple(p.date_livraison);
        h += '<button type="button" class="point" data-point="' + p.id + '" aria-pressed="' + (point === p.id) + '">' +
          '<span class="rond" aria-hidden="true"></span><span><b>' + esc(p.ville) + '</b><small>' + esc(detail) + '</small></span></button>';
      });
      h += '</div>';
    }
    h += '</section>';
    h += '<p class="avis">Prix transport compris. Les fromages à la coupe (300 g, 500 g, 1 kg, jusqu’à 2 kg) ne tombent jamais au gramme près : leur prix est estimé ici, puis calculé au poids réel à l’arrivée. ' + (INV ? 'Vous paierez ' + esc(d.invite.hote) + ' après la pesée, quand vous aurez reçu le montant exact.' : 'Vous paierez seulement quand Jean-Paul vous aura envoyé le montant exact.') + ' Produits sous réserve de disponibilité.</p>';

    if (alerte) h += '<div class="bandeau ' + alerte.type + '" role="alert">' + alerte.html + '</div>';
    if (d.commande) h += '<div class="bandeau info">Votre commande est déjà enregistrée. Modifiez les quantités puis validez à nouveau.</div>';
    if (!d.commande) h += carteInvites();

    var blocs = parFerme(d.categories);
    blocs.forEach(function (bloc) {
     if (blocs.length > 1) h += '<div class="ferme-tete"><h2>' + esc(bloc.ferme.nom) + '</h2></div>';
     bloc.categories.forEach(function (cat) {
      h += '<section class="categorie"><h2>' + esc(cat.nom) + '</h2><div class="liste">';
      cat.produits.forEach(function (pr) {
        var img = pr.photo_url || (PICTOS[pr.lait] ? 'images/lait-' + PICTOS[pr.lait] + '.png' : '');
        var infos = [];
        if (pr.aop) infos.push(pr.aop);
        if (pr.lait_cru === true) infos.push('lait cru'); else if (pr.lait_cru === false) infos.push('lait pasteurisé');
        var desc = [pr.description, infos.join(' · ')].filter(Boolean).join(' · ');
        h += '<article class="produit"><div class="produit-tete">';
        if (pr.photo_url) h += '<button type="button" class="produit-photo" data-zoom="' + esc(pr.photo_url) + '" aria-label="Agrandir la photo : ' + esc(pr.nom) + '"><img src="' + esc(img) + '" alt="" loading="lazy"></button>';
        else if (img) h += '<img src="' + esc(img) + '" alt="" loading="lazy">';
        h += '<div><div class="produit-nom">' + esc(pr.nom) + '</div>';
        if (desc) h += '<div class="produit-info' + (desc.length > 110 ? ' longue" data-plus title="Toucher pour tout lire' : '') + '">' + esc(desc) + '</div>';
        var past = '';
        if (pr.nouveau) past += '<span class="pastille">Nouveau</span>';
        if (pr.si_disponible) past += '<span class="pastille discrete">Si disponible</span>';
        if (past) h += '<div class="pastilles">' + past + '</div>';
        if (pr.minimum_g) {
          var pc = Math.min(100, Math.round(100 * (pr.reserve_g || 0) / pr.minimum_g));
          h += '<div class="jauge">' + esc(poids(pr.reserve_g || 0)) + ' commandés sur ' + esc(poids(pr.minimum_g)) + ' demandés par la ferme' +
            '<div class="jauge-barre" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="' + pc + '"><div style="width:' + pc + '%"></div></div></div>';
        }
        h += '</div></div><div class="portions">';
        // Les grands morceaux (1 kg, 1,5 kg, 2 kg) sont repliés pour garder le bon court
        var grands = pr.portions.filter(function (po) { return po.mode === 'coupe' && po.poids_g >= 1000; });
        var montrerGrands = grandsOuverts[pr.offre_id] || grands.some(function (po) { return qte[po.id] > 0; });
        pr.portions.forEach(function (po) {
          if (grands.indexOf(po) >= 0 && !montrerGrands) return;
          var q = qte[po.id] || 0;
          var plusOff = !po.disponible;
          var sous = '';
          if (po.mode === 'coupe' && po.prix_kg) sous = esc(prix(po.prix_kg)) + ' le kg · prix au poids réel';
          else if (po.mode === 'poids_variable' && po.prix_kg) sous = 'au prix de ' + esc(poids(po.poids_g)) + ' à ' + esc(prix(po.prix_kg)) + ' le kg';
          h += '<div class="portion"><span class="portion-lib">' + esc(po.libelle) + (sous ? '<small>' + sous + '</small>' : '') +
            (plusOff ? '<span class="epuise">Plus assez de stock</span>' : '') + '</span>' +
            '<span class="portion-prix">' + (po.mode === 'coupe' ? '≈ ' : '') + prix(po.prix) + '</span>' +
            '<span class="compteur">' +
            '<button type="button" class="moins" data-moins="' + po.id + '" aria-label="Retirer : ' + esc(pr.nom + ', ' + po.libelle) + '"' + (q ? '' : ' disabled') + '>−</button>' +
            '<output aria-label="Quantité">' + q + '</output>' +
            '<button type="button" class="plus" data-plus="' + po.id + '" aria-label="Ajouter : ' + esc(pr.nom + ', ' + po.libelle) + '"' + (plusOff ? ' disabled' : '') + '>+</button>' +
            '</span></div>';
        });
        if (grands.length && !montrerGrands) {
          h += '<button type="button" class="petit-bouton" data-grands="' + pr.offre_id + '" style="margin:6px 0 0">Plus gros morceau : ' +
            esc(grands.map(function (po) { return po.libelle; }).join(', ').replace(/, ([^,]*)$/, ' ou $1')) + '</button>';
        }
        h += '</div></article>';
      });
      h += '</div></section>';
     });
    });

    if (!INV) h += '<div class="commentaire"><label for="commentaire">Un mot pour Jean-Paul (facultatif)</label>' +
      '<textarea id="commentaire" maxlength="500" placeholder="Ex. : le Cantal est pour ma voisine">' + esc(commentaire) + '</textarea></div>';

    h += '<div class="pied"><div class="pied-ligne"><span id="nb-articles"></span><b id="total"></b></div>' +
      '<button type="button" class="bouton" id="valider">Valider ma commande</button>' +
      '<small>' + (c.close ? 'Campagne clôturée : commande enregistrée par l’admin' : 'Modifiable jusqu’au ' + esc(jourLong(fin)) + ', ' + esc(heure(fin))) + '</small></div>';
    app.innerHTML = h;
    majPied();
  }

  function majPied() {
    var t = total();
    var nb = document.getElementById('nb-articles'), tot = document.getElementById('total'), b = document.getElementById('valider');
    if (!nb) return;
    nb.textContent = t.articles ? t.articles + ' article' + (t.articles > 1 ? 's' : '') + ' · total estimé' : 'Aucun article';
    tot.textContent = prix(t.montant);
    var sansPoint = !data.points.length;
    b.disabled = envoiEnCours || sansPoint || t.articles === 0 || (data.commande && !modifie());
    b.textContent = envoiEnCours ? 'Envoi…' : (sansPoint ? 'Lieu de livraison pas encore indiqué' : (data.commande ? 'Valider les modifications' : 'Valider ma commande'));
  }

  function majPortion(id) {
    var q = qte[id] || 0;
    var m = app.querySelector('[data-moins="' + id + '"]');
    if (m) { m.disabled = !q; m.nextElementSibling.textContent = q; }
    majPied();
  }

  // ---------- Confirmation ----------
  function afficherConfirmation() {
    var d = data, c = d.campagne, cmd = d.commande, fin = new Date(c.cloture);
    var pt = d.points.filter(function (p) { return p.id === cmd.point_id; })[0];
    var h = '';
    if (alerte) h += '<div class="bandeau ' + alerte.type + '" role="alert">' + alerte.html + '</div>';
    h += carteVirementUnique() + dernieres.filter(function (x) { return x.prete && !x.paye; }).map(carteDerniere).join('');
    h += choixCampagnes();
    h += bandeauAdmin();
    h += bandeauInvite();
    h += '<section class="carte"><div class="coche" aria-hidden="true"><svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg></div>' +
      '<h1>Merci ' + esc(d.gourmet.prenom) + ' !</h1><p>Votre commande « ' + esc(c.nom) + ' »' + (c.ferme && fermesListe().length > 1 ? ' (' + esc(c.ferme) + ')' : '') + ' est bien enregistrée.</p>';
    var gpes = lignesParFerme(cmd.lignes, function (l) { var e = portionsParId[l.portion_id]; return l.ferme_id || (e && e.produit.ferme_id); });
    gpes.forEach(function (gp) {
      h += titreFermeRecap(gp.id, gpes.length > 1);
      gp.lignes.forEach(function (l) {
        var e = portionsParId[l.portion_id];
        var nom = l.nom || (e ? e.produit.nom + ', ' + e.portion.libelle : 'Produit');
        // Après la pesée : chaque morceau avec son poids et son prix livraison comprise
        var det = '';
        if (cmd.prete && l.poids_reels && l.poids_reels.length) {
          det = l.poids_reels.map(function (g, i) {
            var pu = l.prix_unites && l.prix_unites[i] != null ? prix(l.prix_unites[i]) : '';
            return (l.quantite > 1 ? 'morceau ' + (i + 1) + ' : ' : 'pesé : ') + (g ? poidsPrecis(g) : '?') + (pu ? ' · ' + pu : '');
          }).join('<br>');
        } else if (cmd.prete && l.quantite > 1 && l.prix_unites) {
          det = l.prix_unites.map(function (pu, i) { return 'pièce ' + (i + 1) + ' : ' + prix(pu); }).join(' · ');
        }
        h += '<div class="recap-ligne' + (l.retiree ? ' retiree' : '') + '"><span>' + l.quantite + ' × ' + esc(nom) +
          (det ? '<small style="display:block;font-size:13px;color:var(--texte-doux)">' + det + '</small>' : '') + '</span>' +
          '<b>' + prix(cmd.prete && l.prix != null ? l.prix : l.quantite * l.prix_unitaire) + '</b></div>';
      });
    });
    if (!INV) h += ligneAjustement(cmd);
    h += '<div class="recap-total"><span>' + (cmd.prete ? (cmd.paye ? 'Montant payé' : 'Montant à payer') : 'Montant estimé') + '</span><b>' + prix(cmd.montant) + '</b></div>';
    if (cmd.prete) h += '<p style="margin:4px 0 0;font-size:13px;color:var(--texte-doux)">Prix au poids réel, livraison comprise.</p>';
    if (pt) h += '<p style="margin-top:10px;font-size:14px;color:var(--texte-doux)">Livraison ' + esc(dateSimple(pt.date_livraison)) + ' · ' + esc([pt.ville, pt.lieu, pt.heure].filter(Boolean).join(', ')) + '</p>';
    if (cmd.commentaire) h += '<p style="font-size:14px;color:var(--texte-doux)">Votre mot : « ' + esc(cmd.commentaire) + ' »</p>';
    h += '</section>';
    // Partage entre plusieurs personnes : toujours visible sous la commande, même payée
    var dcP = dernieres.filter(function (x) { return x.reference === cmd.reference; })[0];
    dcCourante = null;
    if (dcP && dcP.partage && !(dcP.prete && !dcP.paye)) h += cartePartage(dcP);
    else if (!dcP && !INV && cmd.partage && cmd.reference) {
      dcCourante = { reference: cmd.reference, campagne: c.nom, ferme: c.ferme, prete: cmd.prete, paye: cmd.paye, partage: true,
        point: pt ? { date_livraison: pt.date_livraison } : null, lignes: cmd.lignes };
      h += cartePartage(dcCourante);
    }
    h += carteInvites();
    if (!dcP) h += carteEtiquettes('c' + (cmd.reference || 'invite'), cmd.lignes);

    h += '<section class="carte virement"><h2>' + (cmd.paye ? 'Paiement reçu, merci !' : 'Rien à payer pour l’instant') + '</h2>';
    if (!cmd.paye) {
      h += INV ? '<p style="margin:0">À l’arrivée des fromages, Jean-Paul pèse chaque morceau à la coupe. Vous recevrez ensuite le <b>montant exact</b> à régler à ' + esc(data.invite.hote) + ', avec ses coordonnées pour le virement.</p>'
        : '<p style="margin:0">À l’arrivée des fromages, Jean-Paul pèse chaque morceau à la coupe et vous envoie par mail le <b>montant exact</b>, avec ses coordonnées pour le virement.</p>';
    }
    h += '</section>';

    if (cmd.prete) {
      h += '<p class="avis">Cette commande est déjà validée à la pesée. Pour la changer : rubrique « Pesée », bouton « Corriger ».</p>';
    } else {
      h += '<div class="actions"><button type="button" class="bouton second" id="modifier">Modifier ma commande</button>' +
        '<small style="text-align:center;color:var(--texte-doux);font-size:12px">' + (c.close ? 'Commande close pour les gourmets : modifiable seulement depuis l’appli de Jean-Paul' : 'Possible jusqu’au ' + esc(jourLong(fin)) + ', ' + esc(heure(fin))) + '</small>' +
        '<button type="button" class="bouton discret" id="annuler">Annuler ma commande</button></div>';
    }
    app.innerHTML = h;
    window.scrollTo(0, 0);
  }

  // ---------- Actions ----------
  function valider() {
    if (!point) {
      if (!data.points.length) return; // pas encore de point : le bouton est désactivé et le message est affiché à côté
      alerte = { type: 'attention', html: 'Choisissez votre point de livraison en haut de la page.' };
      afficher(); window.scrollTo(0, 0); return;
    }
    var lignes = Object.keys(qte).filter(function (id) { return qte[id] > 0; })
      .map(function (id) { return { portion_id: Number(id), quantite: qte[id] }; });
    envoiEnCours = true; majPied();
    (INV ? rpc('valider_invite', { p_jeton: jeton, p_campagne_id: data.campagne.id, p_lignes: lignes })
      : rpc('valider_commande', { p_jeton: jeton, p_point_id: point, p_lignes: lignes, p_commentaire: commentaire, p_campagne_id: data.campagne.id }))
      .then(function (r) {
        envoiEnCours = false;
        if (r.ok) {
          if (!INV) stocker('fjp_point', String(point));
          alerte = null;
          if (INV && !lignes.length) { alerte = { type: 'info', html: 'Votre commande a été annulée.' }; return charger(); }
          return charger('apres');
        }
        var msg = {
          campagne_close: 'La commande est close : il n’est plus possible de commander. Contactez Jean-Paul si besoin.',
          produit_indisponible: 'Un des produits choisis n’est plus proposé. La liste a été mise à jour, vérifiez votre commande.',
          point_invalide: 'Choisissez à nouveau votre point de livraison.',
          commande_vide: 'Votre commande est vide.',
          deja_pesee: 'Cette commande est déjà validée à la pesée : touchez « Corriger » dans la rubrique « Pesée » de l’appli, puis recommencez.',
          lien_invalide: 'Votre lien ne fonctionne plus. Demandez-en un nouveau à Jean-Paul.'
        }[r.erreur];
        if (INV && r.erreur === 'deja_pesee') msg = 'Les fromages sont déjà pesés : la commande ne peut plus changer.';
        if (r.erreur === 'stock_insuffisant') {
          msg = 'Il n’y a plus assez de stock pour : ' + r.details.map(function (x) {
            return '<b>' + esc(x.produit) + '</b> (il reste ' + esc(poids(x.reste_g)) + ')';
          }).join(', ') + '. Ajustez les quantités puis validez à nouveau.';
        }
        alerte = { type: 'erreur', html: msg || 'La commande n’a pas pu être enregistrée.' };
        return charger('garder').then(function () { window.scrollTo(0, 0); });
      })
      .catch(function () {
        envoiEnCours = false;
        alerte = { type: 'erreur', html: 'La commande n’a pas pu être envoyée. Vérifiez votre connexion Internet, puis réessayez.' };
        afficher(); window.scrollTo(0, 0);
      });
  }

  // ---------- Liste des produits en PDF (créée à la demande, toujours à jour) ----------
  function htmlPdf() {
    var c = data.campagne, fin = new Date(c.cloture);
    var h = '<div style="font-family:Nunito,Arial,sans-serif;color:#12313F;width:720px;padding:24px;background:#fff">' +
      '<div style="display:flex;align-items:center;gap:14px;border-bottom:3px solid #F5A623;padding-bottom:12px">' +
      '<img src="images/logo.png" style="width:56px;height:56px"><div><div style="font-size:24px;font-weight:800;color:#0B6E78">Les Fromages Jean-Paul</div>' +
      '<div style="font-size:15px">' + esc(c.nom) + '</div></div></div>' +
      '<p style="font-size:14px;margin:12px 0">Fin de commande : <b>' + esc(jourLong(fin) + ', ' + heure(fin)) + '</b>' +
      (c.livraison ? ' · Livraison : <b>' + esc(dateSimple(c.livraison)) + '</b>' : '') + '<br>' +
      'Prix transport compris. Fromages à la coupe : prix estimé, calculé au poids réel à l’arrivée. Sous réserve de disponibilité.</p>';
    var blocsPdf = parFerme(data.categories);
    blocsPdf.forEach(function (bloc) {
     if (blocsPdf.length > 1) h += '<div style="font-size:21px;font-weight:800;color:#12313F;margin:22px 0 4px;padding:6px 12px;background:#FDF0D5;border-radius:10px;page-break-after:avoid">' + esc(bloc.ferme.nom) + '</div>';
     bloc.categories.forEach(function (cat) {
      h += '<div style="font-size:18px;font-weight:800;color:#0B6E78;margin:16px 0 6px;page-break-after:avoid">' + esc(cat.nom) + '</div>';
      cat.produits.forEach(function (pr) {
        var img = pr.photo_url || (PICTOS[pr.lait] ? 'images/lait-' + PICTOS[pr.lait] + '.png' : '');
        var infos = [pr.description, pr.aop, pr.lait_cru === true ? 'lait cru' : (pr.lait_cru === false ? 'lait pasteurisé' : '')].filter(Boolean).join(' · ');
        h += '<div style="display:flex;gap:12px;border:1px solid #E2E8EA;border-radius:12px;padding:10px;margin-bottom:8px;page-break-inside:avoid">' +
          (img ? '<img src="' + img + '" style="width:48px;height:48px;border-radius:10px;background:#E3F4F5">' : '<div style="width:48px"></div>') +
          '<div style="flex-grow:1"><div style="font-weight:800;font-size:15px">' + esc(pr.nom) + (pr.si_disponible ? ' <span style="font-weight:600;font-size:12px;color:#8A5A00">(si disponible)</span>' : '') + '</div>' +
          (infos ? '<div style="font-size:12px;color:#3D5560">' + esc(infos) + '</div>' : '') +
          '<table style="width:100%;font-size:13px;margin-top:4px;border-collapse:collapse">' +
          (pr.portions || []).map(function (po) {
            return '<tr><td style="padding:2px 0">' + esc(po.libelle) + (po.mode === 'coupe' && po.prix_kg ? ' <span style="color:#3D5560">(' + esc(prix(po.prix_kg)) + ' le kg)</span>' : '') + '</td>' +
              '<td style="text-align:right;font-weight:700;white-space:nowrap">' + (po.mode === 'coupe' ? '≈ ' : '') + esc(prix(po.prix)) + '</td></tr>';
          }).join('') + '</table></div></div>';
      });
     });
    });
    return h + '<p style="font-size:12px;color:#3D5560;margin-top:14px">Paiement par virement, quand Jean-Paul vous aura envoyé le montant exact.</p></div>';
  }
  function chargerOutilPdf() {
    if (window.html2pdf) return Promise.resolve();
    return new Promise(function (ok, ko) {
      var sc = document.createElement('script');
      sc.src = 'https://cdnjs.cloudflare.com/ajax/libs/html2pdf.js/0.10.1/html2pdf.bundle.min.js';
      sc.onload = ok; sc.onerror = function () { ko(new Error('outil PDF')); };
      document.head.appendChild(sc);
    });
  }
  function telechargerPdf(bouton) {
    var texte = bouton.querySelector('span');
    bouton.disabled = true; texte.textContent = 'Préparation du PDF…';
    var boite = document.createElement('div');
    boite.style.cssText = 'position:fixed;left:-10000px;top:0';
    boite.innerHTML = htmlPdf();
    document.body.appendChild(boite);
    chargerOutilPdf().then(function () {
      return window.html2pdf().set({ margin: 8, image: { type: 'jpeg', quality: 0.9 },
        html2canvas: { scale: 2, useCORS: true, scrollX: 0, scrollY: 0 }, jsPDF: { unit: 'mm', format: 'a4' }, pagebreak: { mode: ['css', 'legacy'] } })
        .from(boite.firstChild).toPdf().get('pdf').then(function (pdf) {
        // Numéro de page en bas de chaque page : 1/3, 2/3, 3/3
        var n = pdf.internal.getNumberOfPages(), L = pdf.internal.pageSize.getWidth(), H = pdf.internal.pageSize.getHeight();
        pdf.setFont('helvetica', 'normal'); pdf.setFontSize(10); pdf.setTextColor(90, 110, 120);
        for (var i = 1; i <= n; i++) { pdf.setPage(i); pdf.text(i + '/' + n, L / 2, H - 3.5, { align: 'center' }); }
        }).outputPdf('blob');
    }).then(function (blob) {
      var a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = (data.campagne && data.campagne.ferme && fermesListe().length > 1 ? 'Liste des fromages - ' + data.campagne.ferme : 'Liste des fromages') + '.pdf';
      document.body.appendChild(a); a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 10000);
    }).catch(function () {
      window.alert('La liste n’a pas pu être préparée. Vérifiez votre connexion Internet et réessayez.');
    }).then(function () { boite.remove(); bouton.disabled = false; texte.textContent = libellePdf(); });
  }

  // Photo d'un produit en grand, et description longue dépliée
  document.addEventListener('click', function (e) {
    var z = e.target.closest('[data-zoom]');
    if (z) {
      var fond = document.createElement('div'); fond.className = 'zoom-photo'; fond.setAttribute('role', 'dialog');
      fond.innerHTML = '<img src="' + esc(z.dataset.zoom) + '" alt=""><button type="button" aria-label="Fermer">×</button>';
      fond.onclick = function () { fond.remove(); };
      document.body.appendChild(fond); return;
    }
    var p = e.target.closest('[data-plus]');
    if (p) p.classList.toggle('ouverte');
  });

  // Étiquettes : produits cochés / décochés
  app.addEventListener('change', function (e) {
    var cb = e.target.closest && e.target.closest('input[data-etiq-cle]'); if (!cb) return;
    var en = etiq[cb.dataset.etiqCle]; if (!en) return;
    en.produits[Number(cb.dataset.etiqI)].coche = cb.checked;
    var n = en.produits.filter(function (x) { return x.coche; }).length;
    var b = app.querySelector('[data-etiq-pdf="' + cb.dataset.etiqCle + '"]');
    if (b) { b.disabled = !n; b.textContent = 'Télécharger ' + n + ' étiquette' + (n > 1 ? 's' : '') + ' (PDF)'; }
  });

  // Partage : choix de la personne pour un morceau
  app.addEventListener('change', function (e) {
    var sel = e.target.closest && e.target.closest('select[data-pt-ligne]'); if (!sel) return;
    var dcP = dcParRef(sel.dataset.ptRef); if (!dcP) return;
    var l = dcP.lignes.filter(function (x) { return x.id === Number(sel.dataset.ptLigne); })[0]; if (!l) return;
    var pour = [];
    for (var i = 0; i < l.quantite; i++) {
      var s2 = app.querySelector('select[data-pt-ligne="' + l.id + '"][data-pt-i="' + i + '"]');
      pour.push(s2 ? s2.value : ((l.pour && l.pour[i]) || ''));
    }
    sel.disabled = true;
    rpc('partager_ligne', { p_jeton: jeton, p_ligne_id: l.id, p_pour: pour }).then(function (r) {
      if (r.erreur) throw new Error(r.erreur);
      l.pour = r.pour; redessinerPartage();
    }).catch(function () { sel.disabled = false; window.alert('Le choix n’a pas pu être enregistré. Vérifiez votre connexion et réessayez.'); });
  });
  app.addEventListener('click', function (e) {
    var t = e.target.closest('button');
    if (!t) return;
    if (t.dataset.campagne) {
      var idc = Number(t.dataset.campagne);
      if (data.campagne && idc === data.campagne.id) return;
      if (vue === 'bon' && modifie() && !window.confirm('Votre commande n’est pas validée. Changer de ferme quand même ? Vos quantités seront perdues.')) return;
      campagneVoulue = idc; alerte = null; grandsOuverts = {};
      app.innerHTML = '<p class="chargement">Chargement…</p>';
      charger(); window.scrollTo(0, 0); return;
    }
    if (t.dataset.grands) { grandsOuverts[t.dataset.grands] = true; var y = window.scrollY; afficher(); window.scrollTo(0, y); return; }
    if (t.dataset.plus) { qte[t.dataset.plus] = (qte[t.dataset.plus] || 0) + 1; majPortion(t.dataset.plus); return; }
    if (t.dataset.moins) { qte[t.dataset.moins] = Math.max(0, (qte[t.dataset.moins] || 0) - 1); majPortion(t.dataset.moins); return; }
    if (t.dataset.point) {
      point = Number(t.dataset.point);
      app.querySelectorAll('.point').forEach(function (b) { b.setAttribute('aria-pressed', String(Number(b.dataset.point) === point)); });
      if (alerte && alerte.type === 'attention') alerte = null;
      majPied();
      // On descend doucement jusqu'aux produits (seulement vers le bas)
      var cible = app.querySelector('.avis') || app.querySelector('.categorie');
      if (cible) {
        var y = cible.getBoundingClientRect().top + window.scrollY - 12;
        var doux = !(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
        if (y > window.scrollY + 20) setTimeout(function () { window.scrollTo({ top: y, behavior: doux ? 'smooth' : 'auto' }); }, 150);
      }
      return;
    }
    if (t.dataset.pdf !== undefined) { telechargerPdf(t); return; }
    if (t.dataset.ptPdf) { recapPersonne(t); return; }
    if (t.dataset.etiqPdf) { telechargerEtiquettes(t); return; }
    if (t.dataset.etiqOuvrir) {
      var eo = etiq[t.dataset.etiqOuvrir]; if (!eo) return;
      eo.ouvert = !eo.ouvert;
      redessinerPartage();
      return;
    }
    if (t.id === 'valider') { valider(); return; }
    if (t.id === 'modifier') { vue = 'bon'; alerte = null; afficher(); window.scrollTo(0, 0); return; }
    if (t.dataset.ptAjouter) {
      var dcA = dcParRef(t.dataset.ptAjouter); if (!dcA) return;
      var champ = app.querySelector('input[data-pt-nom="' + t.dataset.ptAjouter + '"]');
      var nom = champ ? champ.value.trim().slice(0, 40) : '';
      if (!nom || nom.toLowerCase() === 'moi') { if (champ) champ.focus(); return; }
      var liste = nomsPartage(dcA);
      if (liste.indexOf(nom) < 0) liste.push(nom);
      stocker('fjp_noms_' + dcA.reference, JSON.stringify(liste));
      redessinerPartage();
      return;
    }
    if (t.dataset.invCopier) {
      var url = lienInvite(t.dataset.invCopier), lib0 = t.textContent;
      var ok2 = function () { t.textContent = 'Lien copié !'; setTimeout(function () { t.textContent = lib0; }, 2000); };
      if (navigator.clipboard) navigator.clipboard.writeText(url).then(ok2, function () { window.prompt('Copiez ce lien :', url); });
      else window.prompt('Copiez ce lien :', url);
      return;
    }
    if (t.dataset.invEnvoyer) {
      var hote = ((data.gourmet.prenom || '') + ' ' + (data.gourmet.nom || '')).trim();
      navigator.share({ title: 'Commande de fromages', text: 'Bonjour ' + t.dataset.invNom + ', voici ton lien pour choisir tes fromages avec ma commande (' + hote + ') :', url: lienInvite(t.dataset.invEnvoyer) }).catch(function () {});
      return;
    }
    if (t.dataset.invRetirer) {
      if (!window.confirm('Retirer ' + t.dataset.invRetirer + ' ? Son lien ne marchera plus. Les fromages déjà choisis restent sur votre commande, à son nom.')) return;
      rpc('supprimer_invite', { p_jeton: jeton, p_nom: t.dataset.invRetirer }).then(function () { return charger(vue === 'confirmation' ? 'apres' : 'garder'); });
      return;
    }
    if (t.id === 'inv-creer') {
      var nI = document.getElementById('inv-nom'), eI = document.getElementById('inv-email');
      if (!nI.value.trim()) { nI.focus(); return; }
      t.disabled = true;
      rpc('creer_invite', { p_jeton: jeton, p_nom: nI.value, p_email: eI.value }).then(function (r) {
        t.disabled = false;
        if (r.erreur) { window.alert({ email: 'Cet e-mail ne semble pas correct.', nom: 'Indiquez le nom de l’invité.' }[r.erreur] || 'Le lien n’a pas pu être créé.'); return; }
        return charger(vue === 'confirmation' ? 'apres' : 'garder');
      }).catch(function () { t.disabled = false; window.alert('Le lien n’a pas pu être créé. Vérifiez votre connexion.'); });
      return;
    }
    if (t.id === 'inv-iban-ok') {
      t.disabled = true;
      rpc('reglage_iban_partage', { p_jeton: jeton, p_titulaire: document.getElementById('inv-titulaire').value, p_iban: document.getElementById('inv-iban').value }).then(function () {
        t.disabled = false; t.textContent = 'Enregistré ✓'; setTimeout(function () { t.textContent = 'Enregistrer'; }, 2000);
      }).catch(function () { t.disabled = false; window.alert('Non enregistré. Vérifiez votre connexion.'); });
      return;
    }
    if (t.dataset.copier) {
      var ref = t.dataset.copier;
      var fait = function () { t.textContent = 'Copié !'; setTimeout(function () { t.textContent = 'Copier'; }, 2000); };
      if (navigator.clipboard) navigator.clipboard.writeText(ref).then(fait, function () {});
      return;
    }
    if (t.id === 'annuler' && INV) {
      if (!window.confirm('Annuler votre commande ? Vous pourrez en refaire une tant que la commande est ouverte.')) return;
      qte = {}; valider(); return;
    }
    if (t.id === 'annuler') {
      if (!window.confirm(data.campagne.close ? 'Annuler cette commande ? (La campagne est close : seul l’admin peut en refaire une.)' : 'Annuler votre commande ? Vous pourrez en refaire une tant que la commande est ouverte.')) return;
      rpc('annuler_commande', { p_jeton: jeton, p_campagne_id: data.campagne.id }).then(function (r) {
        alerte = r && r.erreur === 'deja_pesee' ? { type: 'erreur', html: 'Cette commande est déjà validée à la pesée : touchez « Corriger » dans « Pesée » d’abord.' }
          : { type: 'info', html: 'Votre commande a été annulée.' };
        return charger();
      }).then(function () { if (data && data.campagne) { vue = 'bon'; afficher(); } });
    }
  });

  app.addEventListener('input', function (e) {
    if (e.target.id === 'commentaire') { commentaire = e.target.value; majPied(); }
  });

  window.addEventListener('beforeunload', function (e) {
    if (data && data.campagne && vue === 'bon' && modifie()) { e.preventDefault(); e.returnValue = ''; }
  });

  charger();
})();
