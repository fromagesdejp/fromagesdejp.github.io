// Les Fromages Jean-Paul — espace de Jean-Paul (admins)
(function () {
  'use strict';

  var C = window.CONFIG;
  var app = document.getElementById('app');
  var onglets = document.getElementById('onglets');
  var qui = document.getElementById('qui');
  var btnDeco = document.getElementById('deconnexion');

  // ---------- Outils ----------
  var euro = new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR' });
  function prix(n) { return euro.format(Number(n) || 0); }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  // « Prénom NOM »
  function sansAccents(t) { return String(t || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, ''); }
  function nomG(g) { g = g || {}; return (g.prenom || '') + ' ' + String(g.nom || '').toUpperCase(); }
  function stocker(cle, val) { try { if (val == null) localStorage.removeItem(cle); else localStorage.setItem(cle, val); } catch (e) {} }
  function lire(cle) { try { return localStorage.getItem(cle); } catch (e) { return null; } }
  var TZ = 'Europe/Paris';
  function dateHeure(iso) {
    if (!iso) return '';
    return new Intl.DateTimeFormat('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', hour: 'numeric', minute: '2-digit', timeZone: TZ }).format(new Date(iso));
  }
  function dateCourte(iso) {
    if (!iso) return '';
    return new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'short', timeZone: TZ }).format(new Date(iso.length === 10 ? iso + 'T12:00:00Z' : iso));
  }
  function kg(g) { return (g / 1000).toLocaleString('fr-FR', { maximumFractionDigits: 2 }) + ' kg'; }
  var STATUTS = { preparation: 'En préparation', ouverte: 'Ouverte', cloturee: 'Clôturée', terminee: 'Terminée' };
  var MOYENS = { virement: 'virement', especes: 'espèces', cheque: 'chèque', autre: 'autre' };

  var toastTimer = null;
  function toast(html, action) {
    var t = document.querySelector('.toast');
    if (t) t.remove();
    t = document.createElement('div');
    t.className = 'toast'; t.setAttribute('role', 'status');
    t.innerHTML = '<span>' + html + '</span>' + (action ? '<button type="button">' + esc(action.libelle) + '</button>' : '');
    if (action) t.querySelector('button').onclick = function () { t.remove(); action.faire(); };
    document.body.appendChild(t);
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.remove(); }, action ? 8000 : 3500);
  }

  // ---------- Connexion (Supabase Auth) ----------
  var session = null;
  try { session = JSON.parse(lire('fjp_admin') || 'null'); } catch (e) { session = null; }

  function auth(chemin, corps) {
    return fetch(C.supabaseUrl + '/auth/v1/' + chemin, {
      method: 'POST',
      headers: { 'apikey': C.supabaseKey, 'Content-Type': 'application/json' },
      body: JSON.stringify(corps)
    }).then(function (r) { return r.json().then(function (j) { return { ok: r.ok, statut: r.status, j: j }; }); });
  }
  function garderSession(j) {
    session = {
      access_token: j.access_token, refresh_token: j.refresh_token,
      expires_at: j.expires_at || Math.floor(Date.now() / 1000) + (j.expires_in || 3600),
      email: j.user && j.user.email
    };
    stocker('fjp_admin', JSON.stringify(session));
  }
  function rafraichir() {
    if (!session || !session.refresh_token) return Promise.reject(new Error('non connecté'));
    return auth('token?grant_type=refresh_token', { refresh_token: session.refresh_token }).then(function (r) {
      // Seul un vrai refus déconnecte ; une panne du serveur laisse la session en place
      if (!r.ok) throw new Error(r.statut >= 400 && r.statut < 500 && r.statut !== 429 ? 'session expirée' : 'Le serveur ne répond pas. Réessayez dans un instant.');
      garderSession(r.j);
    });
  }
  function jetonValide() {
    if (!session) return Promise.reject(new Error('non connecté'));
    if (session.expires_at - 60 > Date.now() / 1000) return Promise.resolve();
    return rafraichir();
  }
  function deconnexion() {
    if (session) {
      fetch(C.supabaseUrl + '/auth/v1/logout', { method: 'POST', headers: { 'apikey': C.supabaseKey, 'Authorization': 'Bearer ' + session.access_token } }).catch(function () {});
    }
    session = null; stocker('fjp_admin', null);
    afficherConnexion();
  }

  // Appel à la base, en tant qu'admin connecté
  function api(chemin, options, deuxiemeEssai) {
    options = options || {};
    return jetonValide().then(function () {
      var h = { 'apikey': C.supabaseKey, 'Authorization': 'Bearer ' + session.access_token, 'Content-Type': 'application/json' };
      if (options.method && options.method !== 'GET') h['Prefer'] = 'return=representation';
      return fetch(C.supabaseUrl + '/rest/v1/' + chemin, { method: options.method || 'GET', headers: h, body: options.body ? JSON.stringify(options.body) : undefined });
    }).then(function (r) {
      if (r.status === 401 && !deuxiemeEssai) return rafraichir().then(function () { return api(chemin, options, true); });
      return r.text().then(function (t) {
        var j = t ? JSON.parse(t) : null;
        if (!r.ok) throw new Error((j && (j.message || j.hint)) || 'Erreur ' + r.status);
        return j;
      });
    });
  }

  function afficherConnexion(msg) {
    onglets.hidden = true; btnDeco.hidden = true; qui.textContent = '';
    app.innerHTML = '<form class="carte" id="form-connexion"><h1>Connexion</h1>' +
      (msg ? '<p class="erreur-txt" role="alert">' + esc(msg) + '</p>' : '') +
      '<div class="champ"><label for="email">Adresse e-mail</label><input id="email" type="email" autocomplete="username" required></div>' +
      '<div class="champ"><label for="mdp">Mot de passe</label><input id="mdp" type="password" autocomplete="current-password" required></div>' +
      '<button class="bouton" type="submit">Se connecter</button></form>';
    document.getElementById('form-connexion').onsubmit = function (e) {
      e.preventDefault();
      var b = e.target.querySelector('button'); b.disabled = true; b.textContent = 'Connexion…';
      auth('token?grant_type=password', { email: document.getElementById('email').value.trim(), password: document.getElementById('mdp').value })
        .then(function (r) {
          if (!r.ok) { afficherConnexion('Adresse ou mot de passe incorrect.'); return; }
          garderSession(r.j);
          demarrer();
        }).catch(function () { afficherConnexion('Connexion impossible. Vérifiez Internet.'); });
    };
  }

  // ---------- Navigation ----------
  // Une notification peut ouvrir l'appli directement sur une rubrique (…/admin/#commandes)
  var vueCourante = location.hash.slice(1) || lire('fjp_vue') || 'accueil';
  if (location.hash) history.replaceState(null, '', location.pathname);
  var campagne = null;
  var campagnes = [];   // campagnes en cours (une par ferme possible)
  var points = [];
  // Barre « quelle campagne ? » sous les onglets (quand plusieurs fermes ont une campagne en cours)
  var barreCamp = document.createElement('div');
  barreCamp.id = 'choix-campagne'; barreCamp.className = 'filtres choix-campagne'; barreCamp.hidden = true;
  app.parentNode.insertBefore(barreCamp, app);
  barreCamp.addEventListener('click', function (e) {
    var b = e.target.closest('[data-camp]'); if (!b) return;
    stocker('fjp_campagne', b.dataset.camp); aller(vueCourante);
  });
  var VUES_CAMPAGNE = { accueil: 1, commandes: 1, paiements: 1, ferme: 1, produits: 1, gourmets: 1 };
  function dessinerBarreCamp(vue) {
    if (campagnes.length < 2 || !VUES_CAMPAGNE[vue]) { barreCamp.hidden = true; barreCamp.innerHTML = ''; return; }
    barreCamp.hidden = false;
    barreCamp.innerHTML = campagnes.map(function (c) {
      return '<button type="button" data-camp="' + c.id + '" aria-pressed="' + (campagne && c.id === campagne.id) + '">' +
        esc((c.ferme && c.ferme.nom) || '') + '<small>' + esc(c.nom) + ' · ' + esc(STATUTS[c.statut]) + '</small></button>';
    }).join('');
  }

  function aller(vue) {
    if (vue === 'pesee') vue = 'commandes'; // Commandes et Pesée ne font plus qu'une rubrique
    vueCourante = vue; if (vue !== 'bon' && vue !== 'macommande') stocker('fjp_vue', vue);
    onglets.querySelectorAll('button').forEach(function (b) {
      if (b.dataset.vue === vue) { b.setAttribute('aria-current', 'page'); onglets.scrollLeft = b.offsetLeft - onglets.offsetLeft - (onglets.clientWidth - b.offsetWidth) / 2; } else b.removeAttribute('aria-current');
    });
    app.innerHTML = '<p class="chargement">Chargement…</p>';
    app.onclick = null; app.onchange = null; app.onkeydown = null;
    // L'accueil est dans admin-accueil.js (l'ancien reste en secours)
    var f = { accueil: (window.FJP_VUES && window.FJP_VUES.accueil) || vueAccueil, commandes: (window.FJP_VUES && window.FJP_VUES.pesee) || vueCommandes, paiements: vuePaiements, gourmets: vueGourmets, ferme: vueFerme, reglages: vueReglages }[vue] || (window.FJP_VUES && window.FJP_VUES[vue]) || vueAccueil;
    chargerCampagne().then(function () { return window.FJP_WA ? window.FJP_WA.pret() : null; }).then(function () { dessinerBarreCamp(vue); return f(); }).catch(erreur);
    window.scrollTo(0, 0);
  }
  onglets.addEventListener('click', function (e) { var b = e.target.closest('button'); if (b) aller(b.dataset.vue); });
  btnDeco.onclick = deconnexion;

  function erreur(e) {
    if (/non connecté|session expirée/.test(e.message)) { deconnexion(); return; }
    app.innerHTML = '<div class="carte"><h1>Oups…</h1><p class="erreur-txt">' + esc(e.message) + '</p><button class="btn" type="button" id="reessayer">Réessayer</button></div>';
    document.getElementById('reessayer').onclick = function () { aller(vueCourante); };
  }

  function chargerCampagne() {
    return api('campagnes?select=*,ferme:fermes(nom,ordre)&statut=neq.terminee&order=cloture.desc').then(function (l) {
      var rang = { ouverte: 0, cloturee: 1, preparation: 2 };
      l.sort(function (a, b) { return (rang[a.statut] - rang[b.statut]) || (((a.ferme || {}).ordre || 0) - ((b.ferme || {}).ordre || 0)); });
      campagnes = l;
      // La campagne choisie dans la barre (gardée sur l'appareil), sinon la plus avancée
      var voulue = Number(lire('fjp_campagne'));
      campagne = l.filter(function (c) { return c.id === voulue; })[0] || l[0] || null;
      if (!campagne) { points = []; return; }
      return api('points_livraison?select=*&campagne_id=eq.' + campagne.id + '&order=ordre,id').then(function (p) { points = p; });
    });
  }
  function sansCampagne() {
    app.innerHTML = '<div class="carte"><h1>Aucune campagne en cours</h1><p>Créez-en une dans la rubrique « Campagnes ».</p></div>';
  }

  function chargerCommandes() {
    return api('commandes?select=id,numero,reference,montant,ajustement,ajustement_motif,paye,moyen,paye_le,montant_recu,recupere,commentaire,point_id,prete_le,created_at,updated_at,gourmet_id,' +
      'gourmet:gourmets(prenom,nom,email,telephone),' +
      'lignes(quantite,prix_unitaire,retiree,poids_reels,prix_final,portion:portions(libelle,ordre,offre:offres(ordre,produit:produits(nom))))' +
      '&campagne_id=eq.' + campagne.id + '&statut=eq.validee&order=created_at.desc');
  }
  function nomPoint(id) { var p = points.filter(function (x) { return x.id === id; })[0]; return p ? p.ville : ''; }
  function nbArticles(c) { return c.lignes.reduce(function (a, l) { return a + (l.retiree ? 0 : l.quantite); }, 0); }

  // ---------- Accueil ----------
  function vueAccueil() {
    if (!campagne) { sansCampagne(); return; }
    return Promise.all([chargerCommandes(), api('gourmets?select=id&actif=eq.true')]).then(function (r) {
      var cmds = r[0], gourmets = r[1];
      var total = cmds.reduce(function (a, c) { return a + Number(c.montant); }, 0);
      var aPayer = cmds.filter(function (c) { return !c.paye; });
      var attendu = aPayer.reduce(function (a, c) { return a + Number(c.montant); }, 0);
      var sans = Math.max(0, gourmets.length - cmds.length);
      var h = '<div id="ma-commande"></div><section class="carte"><div style="display:flex;gap:8px;align-items:center"><h1 style="flex-grow:1">' + esc(campagne.nom) + '</h1>' +
        '<span class="pastille discrete">' + esc(STATUTS[campagne.statut]) + '</span></div>' +
        '<p style="color:var(--texte-doux);font-size:14px">Clôture ' + esc(dateHeure(campagne.cloture)) + (campagne.livraison ? ' · livraison ' + esc(dateCourte(campagne.livraison)) : '') + '</p>' +
        '<div class="grille2">' +
        '<div class="stat"><b>' + cmds.length + '</b><span>commande' + (cmds.length > 1 ? 's' : '') + ' reçue' + (cmds.length > 1 ? 's' : '') + '</span></div>' +
        '<div class="stat"><b>' + prix(total) + '</b><span>au total</span></div>' +
        '<div class="stat jaune"><b>' + sans + '</b><span>gourmet' + (sans > 1 ? 's' : '') + ' n’ont pas encore commandé</span></div>' +
        '<div class="stat jaune"><b>' + aPayer.length + '</b><span>à payer · ' + prix(attendu) + ' attendus</span></div>' +
        '</div></section>' +
        '<div class="actions">' +
        '<button class="bouton" type="button" data-aller="commandes">Voir les commandes</button>' +
        '<button class="bouton second" type="button" data-aller="ferme">Bon de commande pour la ferme</button>' +
        '<button class="bouton second" type="button" data-aller="paiements">Paiements</button>' +
        '<button class="bouton second" type="button" data-aller="gourmets">Mes gourmets et leurs liens</button></div>' +
        '<section class="carte"><h2 style="margin:0 0 10px;font-size:18px">Mails</h2><div class="actions" style="margin:0">' +
        '<button class="bouton" type="button" data-arrivee>Les fromages sont arrivés : prévenir tout le monde</button>' +
        '<button class="bouton second" type="button" data-ouverture>Envoyer le mail d’ouverture aux gourmets qui ne l’ont pas reçu</button></div>' +
        '<p style="font-size:13px;color:var(--texte-doux);margin:10px 0 0">Automatiques : confirmation à chaque commande, mail à l’ouverture, rappels avant la fin (réglables dans « Campagnes »).</p></section>';
      app.innerHTML = h;
      if (window.FJP_CARTE_MA_COMMANDE) window.FJP_CARTE_MA_COMMANDE();
      app.onclick = function (e) {
        var b = e.target.closest('button'); if (!b) return;
        if (b.dataset.arrivee !== undefined) {
          if (!window.confirm('Prévenir les ' + cmds.length + ' gourmets qui ont commandé que les fromages sont arrivés ?')) return;
          b.disabled = true;
          api('rpc/annoncer_arrivee', { method: 'POST', body: { p_campagne_id: campagne.id } }).then(function (n) { toast(n + ' mail(s) envoyé(s)'); })
            .catch(function (err) { b.disabled = false; toast('Erreur : ' + esc(err.message)); });
        }
        if (b.dataset.ouverture !== undefined) {
          b.disabled = true;
          api('rpc/annoncer_ouverture', { method: 'POST', body: { p_campagne_id: campagne.id } }).then(function (n) { toast(n + ' mail(s) envoyé(s)'); })
            .catch(function (err) { b.disabled = false; toast('Erreur : ' + esc(err.message)); });
        }
      };
    });
  }
  app.addEventListener('click', function (e) { var b = e.target.closest('[data-aller]'); if (b) aller(b.dataset.aller); });

  // ---------- Commandes ----------
  var filtrePoint = 'tous';
  function vueCommandes() {
    if (!campagne) { sansCampagne(); return; }
    return chargerCommandes().then(function (cmds) {
      function dessiner() {
        var liste = cmds.filter(function (c) { return filtrePoint === 'tous' || c.point_id === Number(filtrePoint); });
        var somme = liste.reduce(function (a, c) { return a + Number(c.montant); }, 0);
        var h = '<div class="filtres" style="margin-top:16px"><button type="button" data-filtre="tous" aria-pressed="' + (filtrePoint === 'tous') + '">Toutes</button>';
        points.forEach(function (p) { h += '<button type="button" data-filtre="' + p.id + '" aria-pressed="' + (String(filtrePoint) === String(p.id)) + '">' + esc(p.ville) + '</button>'; });
        h += '</div><p class="avis">' + liste.length + ' commande' + (liste.length > 1 ? 's' : '') + ' · ' + prix(somme) + '</p><div class="liste" style="margin-top:8px">';
        if (!liste.length) h += '<div class="ligne"><span class="txt">Aucune commande pour l’instant.</span></div>';
        liste.forEach(function (c) {
          var g = c.gourmet || {};
          h += '<div><button type="button" class="ligne" data-ouvrir="' + c.id + '" style="width:100%;background:none;border:none;text-align:left;cursor:pointer;color:inherit;font:inherit">' +
            '<span class="txt"><b>' + esc(nomG(g)) + '</b><small>' + nbArticles(c) + ' article(s) · ' + esc(nomPoint(c.point_id)) + ' · ' + esc(c.reference || '') + '</small></span>' +
            (c.commentaire ? '<span class="pastille">un mot</span>' : '') +
            '<span class="mt">' + prix(c.montant) + '</span></button>' +
            '<div class="detail" id="detail-' + c.id + '" hidden>';
          c.lignes.slice().sort(function (a, b) { return (a.portion.offre.ordre - b.portion.offre.ordre) || (a.portion.ordre - b.portion.ordre); }).forEach(function (l) {
            h += '<div' + (l.retiree ? ' style="text-decoration:line-through;color:var(--texte-doux)"' : '') + '><span>' + l.quantite + ' × ' + esc(l.portion.offre.produit.nom + ', ' + l.portion.libelle) + (l.poids_reels ? ' <small>(' + l.poids_reels.map(function (x) { return x + ' g'; }).join(' + ') + ')</small>' : '') + '</span><b>' + prix(l.prix_final != null ? l.prix_final : l.quantite * l.prix_unitaire) + '</b></div>';
          });
          if (c.commentaire) h += '<p style="margin:8px 0 0"><b>Son mot :</b> « ' + esc(c.commentaire) + ' »</p>';
          h += '<p style="margin:8px 0 0;color:var(--texte-doux)">' + esc([g.email, g.telephone].filter(Boolean).join(' · ')) + '</p>' +
            '<p style="margin:8px 0 0">' + (c.paye ? 'Payée (' + esc(MOYENS[c.moyen] || '') + ')' : (c.prete_le ? 'Validée, pas encore payée' : 'En attente de pesée (montant estimé)')) + '</p></div></div>';
        });
        h += '</div>';
        app.innerHTML = h;
      }
      dessiner();
      app.onclick = function (e) {
        var f = e.target.closest('[data-filtre]');
        if (f) { filtrePoint = f.dataset.filtre; dessiner(); return; }
        var o = e.target.closest('[data-ouvrir]');
        if (o) { var d = document.getElementById('detail-' + o.dataset.ouvrir); d.hidden = !d.hidden; }
      };
    });
  }

  // ---------- Paiements ----------
  function vuePaiements() {
    if (!campagne) { sansCampagne(); return; }
    return Promise.all([
      chargerCommandes(),
      // Commandes validées et non payées des mêmes gourmets dans les autres campagnes (autre ferme) :
      // le gourmet peut tout payer en un seul virement
      api('commandes?select=id,reference,montant,gourmet_id,paye,campagne:campagnes(nom,statut)&statut=eq.validee&paye=eq.false&prete_le=not.is.null&campagne_id=neq.' + campagne.id)
        .then(function (l) { return l.filter(function (x) { return x.campagne && x.campagne.statut !== 'terminee'; }); }).catch(function () { return []; })
    ]).then(function (rr) {
      var cmds = rr[0], autres = rr[1];
      var recherche = '';
      function autresDe(c) { return autres.filter(function (x) { return x.gourmet_id === c.gourmet_id && !x.paye; }); }
      function dessiner() {
        var payes = cmds.filter(function (c) { return c.paye; });
        // Seules les commandes validées par JP (après la pesée) peuvent être payées
        var aPayer = cmds.filter(function (c) { return !c.paye && c.prete_le; });
        var enAttente = cmds.filter(function (c) { return !c.paye && !c.prete_le; });
        var attendu = aPayer.reduce(function (a, c) { return a + Number(c.montant); }, 0);
        var q = recherche.toLowerCase().replace(',', '.');
        var vis = aPayer.filter(function (c) {
          if (!q) return true;
          var g = c.gourmet || {};
          var tot = autresDe(c).reduce(function (a, x) { return a + Number(x.montant); }, Number(c.montant));
          return (g.prenom + ' ' + g.nom + ' ' + (c.reference || '')).toLowerCase().indexOf(q) >= 0 || String(Number(c.montant).toFixed(2)).indexOf(q) >= 0 || String(tot.toFixed(2)).indexOf(q) >= 0;
        }).sort(function (a, b) { return (a.gourmet.nom || '').localeCompare(b.gourmet.nom || ''); });
        var h = '<section class="carte"><div class="grille2" style="grid-template-columns:repeat(3,minmax(0,1fr))">' +
          '<div class="stat"><b>' + payes.length + '</b><span>payés</span></div>' +
          '<div class="stat jaune"><b>' + aPayer.length + '</b><span>à payer</span></div>' +
          '<div class="stat"><b style="font-size:19px">' + prix(attendu) + '</b><span>attendus</span></div></div></section>' +
          '<div class="champ" style="margin:0 16px 12px"><label for="cherche">Chercher un nom, une référence ou un montant</label>' +
          '<input id="cherche" type="search" value="' + esc(recherche) + '" placeholder="Ex. : Martin ou 48,60"></div>' +
          (enAttente.length ? '<button type="button" class="bandeau info" data-aller="pesee" style="display:block;width:calc(100% - 32px);margin:0 16px 12px;text-align:left;cursor:pointer;font:inherit;border:0">' + enAttente.length + ' commande' + (enAttente.length > 1 ? 's' : '') + ' en attente de préparation : le gourmet pourra payer quand vous l’aurez validée. <b>Aller aux commandes ›</b></button>' : '') +
          '<h2 style="margin:8px 16px;font-size:17px">Reste à payer</h2><div class="liste">';
        if (!vis.length) h += '<div class="ligne"><span class="txt">' + (aPayer.length ? 'Aucun résultat.' : (enAttente.length ? 'Rien à encaisser pour l’instant.' : 'Tout est payé !')) + '</span></div>';
        vis.forEach(function (c) {
          var g = c.gourmet || {};
          // Boutons en grille : 2 par ligne sur téléphone, 4 côte à côte sur grand écran (rien ne dépasse)
          var au = autresDe(c), total = au.reduce(function (a, x) { return a + Number(x.montant); }, Number(c.montant));
          var aj = Number(c.ajustement) || 0;
          h += '<div class="ligne" style="flex-wrap:wrap"><span class="txt"><b>' + esc(nomG(g)) + '</b><small>' + esc(c.reference || '') + ' · ' + esc(nomPoint(c.point_id)) +
            (aj ? '<br><span style="color:#8A5A00">dont ' + (aj > 0 ? 'ajout ' : 'déduction ') + esc(prix(Math.abs(aj))) + (c.ajustement_motif ? ' (' + esc(c.ajustement_motif) + ')' : '') + '</span>' : '') + '</small></span>' +
            '<span class="mt">' + prix(c.montant) + '</span>' +
            (au.length ? '<span style="width:100%;font-size:13px;color:var(--texte-doux);margin-top:2px">Aussi à payer : ' + au.map(function (x) { return esc((x.campagne && x.campagne.nom) || '') + ' ' + prix(x.montant); }).join(', ') +
              ' → <b style="color:var(--texte)">' + prix(total) + ' en un seul virement</b></span>' : '') +
            '<span style="display:grid;grid-template-columns:repeat(auto-fit,minmax(120px,1fr));gap:8px;width:100%;min-width:0;margin-top:4px">' +
            '<button class="btn" type="button" data-payer="' + c.id + '" data-moyen="virement">Virement reçu' + (au.length ? ' (' + prix(c.montant) + ')' : '') + '</button>' +
            (au.length ? '<button class="btn" type="button" data-payer-tout="' + c.id + '">Virement unique reçu (' + prix(total) + ')</button>' : '') +
            '<button class="btn clair" type="button" data-relancer="' + c.id + '">Relancer</button>' +
            (g.telephone && window.FJP_WA ? window.FJP_WA.bouton(g.telephone, window.FJP_WA.messages.relance(g, c, campagne), 'Relancer par WhatsApp') : '') + '</span></div>';
        });
        h += '</div>';
        if (payes.length) {
          h += '<h2 style="margin:20px 16px 8px;font-size:17px">Déjà payés</h2><div class="liste">';
          payes.forEach(function (c) {
            var g = c.gourmet || {};
            h += '<div class="ligne"><span class="txt"><b>' + esc(nomG(g)) + '</b><small>' + esc(MOYENS[c.moyen] || '') + (c.paye_le ? ' · ' + esc(dateCourte(c.paye_le)) : '') + '</small></span>' +
              '<span class="mt">' + prix(c.montant) + '</span><button class="btn rouge" type="button" data-annuler="' + c.id + '">Annuler</button></div>';
          });
          h += '</div>';
        }
        app.innerHTML = h;
        var inp = document.getElementById('cherche');
        inp.oninput = function () { recherche = inp.value; var pos = inp.selectionStart; dessiner(); var n = document.getElementById('cherche'); n.focus(); n.setSelectionRange(pos, pos); };
      }
      function marquer(id, paye, moyen) {
        var c = cmds.filter(function (x) { return x.id === id; })[0];
        var corps = paye ? { paye: true, moyen: moyen, paye_le: new Date().toISOString() } : { paye: false, moyen: null, paye_le: null };
        return api('commandes?id=eq.' + id, { method: 'PATCH', body: corps }).then(function () {
          Object.assign(c, corps); dessiner();
          if (paye) toast(esc(nomG(c.gourmet)) + ' : payé (' + esc(MOYENS[moyen]) + ')', { libelle: 'Annuler', faire: function () { marquer(id, false); } });
        }).catch(function (e) { toast('Erreur : ' + esc(e.message)); });
      }
      dessiner();
      app.onclick = function (e) {
        var p = e.target.closest('[data-payer]');
        if (p) { p.disabled = true; marquer(Number(p.dataset.payer), true, p.dataset.moyen); return; }
        var pt = e.target.closest('[data-payer-tout]');
        if (pt) {
          var c0 = cmds.filter(function (x) { return x.id === Number(pt.dataset.payerTout); })[0];
          var au2 = autresDe(c0);
          pt.disabled = true;
          var corps = { paye: true, moyen: 'virement', paye_le: new Date().toISOString() };
          Promise.all(au2.map(function (x) { return api('commandes?id=eq.' + x.id, { method: 'PATCH', body: corps }); })).then(function () {
            au2.forEach(function (x) { x.paye = true; });
            return marquer(c0.id, true, 'virement');
          }).then(function () {
            toast(esc(nomG(c0.gourmet)) + ' : ' + (au2.length + 1) + ' commandes payées par un seul virement', { libelle: 'Annuler', faire: function () {
              Promise.all(au2.map(function (x) { return api('commandes?id=eq.' + x.id, { method: 'PATCH', body: { paye: false, moyen: null, paye_le: null } }); }))
                .then(function () { au2.forEach(function (x) { x.paye = false; }); marquer(c0.id, false); });
            } });
          }).catch(function (er) { pt.disabled = false; toast('Erreur : ' + esc(er.message)); });
          return;
        }
        var a = e.target.closest('[data-annuler]');
        if (a) { marquer(Number(a.dataset.annuler), false); return; }
        var rl = e.target.closest('[data-relancer]');
        if (rl) {
          var cr = cmds.filter(function (x) { return x.id === Number(rl.dataset.relancer); })[0];
          if (!window.confirm('Envoyer un mail de rappel de paiement à ' + nomG(cr.gourmet) + ' ?')) return;
          rl.disabled = true;
          api('rpc/relancer_paiement', { method: 'POST', body: { p_commande_id: cr.id } }).then(function () { toast('Rappel envoyé à ' + esc(nomG(cr.gourmet))); })
            .catch(function (err) { rl.disabled = false; toast('Erreur : ' + esc(err.message)); });
        }
      };
    });
  }

  // ---------- Gourmets ----------
  function vueGourmets() {
    return Promise.all([
      api('gourmets?select=id,numero,prenom,nom,email,email2,telephone,ville_habituelle,actif,jeton,jeton_cree_le,created_at,solde,solde_motif&order=actif.desc,nom,prenom'),
      api('commandes?select=id,gourmet_id,campagne_id,montant,paye,prete_le,created_at,reference,ajustement,ajustement_motif&statut=eq.validee'),
      api('campagnes?select=id,nom,cloture,statut,exclus,ferme:fermes(nom)&order=cloture.desc'),
      // Réglage de l'alerte « gourmet inactif » (absent tant que la base n'est pas mise à jour)
      api('reglages?select=alerte_mois,alerte_campagnes&id=eq.1').then(function (r) { return r[0] || {}; }, function () { return null; })
    ]).then(function (rr) {
      var gs = rr[0], cmdsG = rr[1], camps = rr[2], alerte = rr[3];
      var plusieursFermes = camps.some(function (c) { return c.ferme && camps[0].ferme && c.ferme.nom !== camps[0].ferme.nom; });
      var campDe = {}; camps.forEach(function (c) { campDe[c.id] = c; });
      var cmdDe = {}; // cmdDe[gourmet][campagne] = commande
      cmdsG.forEach(function (c) { (cmdDe[c.gourmet_id] = cmdDe[c.gourmet_id] || {})[c.campagne_id] = c; });
      var filtreG = 'tous';   // tous | oui | non | alerte
      var histo = null;       // gourmet dont l'historique est ouvert
      function invite(g, c) { return g.actif && (c.exclus || []).indexOf(g.id) < 0; }
      // Inactivité : depuis la dernière commande (ou l'inscription), mois écoulés et campagnes manquées
      function inactivite(g) {
        var mes = cmdDe[g.id] || {}, ref = null;
        Object.keys(mes).forEach(function (cid) { var d = mes[cid].created_at; if (!ref || d > ref) ref = d; });
        var jamais = !ref; if (!ref) ref = g.created_at;
        var mois = Math.floor((Date.now() - new Date(ref).getTime()) / (30.44 * 86400000));
        var manquees = camps.filter(function (c) { return (c.statut === 'cloturee' || c.statut === 'terminee') && c.cloture > ref && invite(g, c) && !mes[c.id]; }).length;
        var r = { jamais: jamais, mois: mois, manquees: manquees, alerte: '' };
        if (alerte && g.actif) {
          var parMois = alerte.alerte_mois && mois >= alerte.alerte_mois, parCamp = alerte.alerte_campagnes && manquees >= alerte.alerte_campagnes;
          if (parMois || parCamp) {
            r.alerte = jamais ? 'Jamais commandé' + (parMois ? ' (inscrit il y a ' + mois + ' mois)' : ' (' + manquees + ' campagne' + (manquees > 1 ? 's' : '') + ')')
              : parMois ? 'Aucune commande depuis ' + mois + ' mois' : manquees + ' campagnes de suite sans commande';
          }
        }
        return r;
      }
      function etatCampagne(g) {
        if (!campagne) return null;
        var c = (cmdDe[g.id] || {})[campagne.id];
        if (c) return { cle: 'oui', html: '<span class="g-etat oui">✓ ' + esc(prix(c.montant)) + '</span>' };
        if (invite(g, campagne)) return { cle: 'non', html: '<span class="g-etat non">Pas encore</span>' };
        return { cle: 'hors', html: g.actif ? '<span class="g-etat hors">Non invité</span>' : '' };
      }
      function resumeCampagne() {
        if (!campagne) return '';
        var invites = gs.filter(function (g) { return invite(g, campagne); });
        var ont = gs.filter(function (g) { return (cmdDe[g.id] || {})[campagne.id]; });
        var total = ont.reduce(function (a, g) { return a + Number(cmdDe[g.id][campagne.id].montant || 0); }, 0);
        var base = Math.max(invites.length, ont.length) || 1, pc = Math.round(100 * ont.length / base);
        var R = 34, C = 2 * Math.PI * R;
        var nbAlerte = alerte ? gs.filter(function (g) { return inactivite(g).alerte; }).length : 0;
        function pil(cle, txt) { return '<button type="button" data-filtre-g="' + cle + '" aria-pressed="' + (filtreG === cle) + '">' + txt + '</button>'; }
        return '<section class="carte g-resume"><div class="g-anneau"><svg viewBox="0 0 80 80" width="88" height="88" aria-hidden="true">' +
          '<circle cx="40" cy="40" r="' + R + '" fill="none" stroke="#E3F4F5" stroke-width="9"/>' +
          '<circle cx="40" cy="40" r="' + R + '" fill="none" stroke="var(--canard)" stroke-width="9" stroke-linecap="round" stroke-dasharray="' + (C * pc / 100).toFixed(1) + ' ' + C.toFixed(1) + '" transform="rotate(-90 40 40)"/></svg>' +
          '<div><b>' + ont.length + '</b><small>sur ' + invites.length + '</small></div></div>' +
          '<div style="min-width:0"><div class="g-resume-titre">' + esc(campagne.nom) + '</div>' +
          '<div style="font-size:14px;color:var(--texte-doux)">' + (plusieursFermes && campagne.ferme ? esc(campagne.ferme.nom) + ' · ' : '') + esc(STATUTS[campagne.statut] || '') + '</div>' +
          '<div style="margin-top:4px;font-size:15px"><b>' + ont.length + ' gourmet' + (ont.length > 1 ? 's ont' : ' a') + ' commandé</b> · ' + esc(prix(total)) + '</div>' +
          '<div style="font-size:14px;color:var(--texte-doux)">' + (invites.length - ont.length > 0 ? (invites.length - ont.length) + ' pas encore' : 'Tous les invités ont commandé 🎉') + '</div></div></section>' +
          '<div class="filtres">' + pil('tous', 'Tous') + pil('oui', '✓ Ont commandé (' + ont.length + ')') +
          pil('non', 'Pas encore (' + Math.max(0, invites.length - invites.filter(function (g) { return (cmdDe[g.id] || {})[campagne.id]; }).length) + ')') +
          (alerte ? pil('alerte', '⚠️ Inactifs (' + nbAlerte + ')') : '') + '</div>';
      }
      function carteAlerte() {
        if (!alerte) return '';
        var actif = alerte.alerte_mois || alerte.alerte_campagnes;
        return '<details class="carte g-alerte-reglage"' + (actif ? '' : '') + '><summary>⚠️ Alerte « gourmet inactif » : ' +
          (actif ? esc([alerte.alerte_mois ? alerte.alerte_mois + ' mois' : '', alerte.alerte_campagnes ? alerte.alerte_campagnes + ' campagne' + (alerte.alerte_campagnes > 1 ? 's' : '') : ''].filter(Boolean).join(' ou ')) : 'désactivée') + '</summary>' +
          '<p style="margin:8px 0;font-size:14px;color:var(--texte-doux)">Un gourmet actif est signalé ⚠️ s’il n’a rien commandé depuis… (laisser vide pour ne pas utiliser un critère)</p>' +
          '<div class="grille2"><div class="champ"><label for="al-mois">Nombre de mois</label><input id="al-mois" type="number" min="1" max="60" inputmode="numeric" value="' + (alerte.alerte_mois || '') + '" placeholder="Ex. 6"></div>' +
          '<div class="champ"><label for="al-camp">ou nombre de campagnes de suite</label><input id="al-camp" type="number" min="1" max="50" inputmode="numeric" value="' + (alerte.alerte_campagnes || '') + '" placeholder="Ex. 3"></div></div>' +
          '<button class="btn" type="button" id="al-enr">Enregistrer</button></details>';
      }
      function historique(g) {
        var mes = cmdDe[g.id] || {}, ina = inactivite(g);
        var liste = camps.filter(function (c) { return c.statut !== 'preparation' && (mes[c.id] || (invite(g, c) && c.cloture > g.created_at)); });
        var nb = Object.keys(mes).length, total = Object.keys(mes).reduce(function (a, k) { return a + Number(mes[k].montant || 0); }, 0);
        var h = '<div class="detail g-histo"><p style="margin:0 0 8px"><b>Historique de ' + esc(g.prenom) + '</b><br><small>Gourmet depuis le ' + esc(dateCourte(g.created_at)) + ' · ' +
          nb + ' commande' + (nb > 1 ? 's' : '') + (nb ? ' · ' + esc(prix(total)) + ' en tout' : '') + '<br>' +
          (ina.jamais ? 'Aucune commande pour l’instant' : 'Dernière commande il y a ' + (ina.mois ? ina.mois + ' mois' : 'moins d’un mois') + (ina.manquees ? ' · ' + ina.manquees + ' campagne' + (ina.manquees > 1 ? 's' : '') + ' sans commande depuis' : '')) + '</small></p>';
        if (!liste.length) h += '<p style="margin:0;font-size:14px">Pas encore de campagne.</p>';
        else h += '<ul class="g-histo-liste">' + liste.map(function (c) {
          var co = mes[c.id];
          return '<li class="' + (co ? 'oui' : 'non') + '"><span><b>' + esc(c.nom) + '</b><small>' + (plusieursFermes && c.ferme ? esc(c.ferme.nom) + ' · ' : '') + 'fin le ' + esc(dateCourte(c.cloture)) + '</small></span>' +
            '<span class="g-histo-mt">' + (co ? esc(prix(co.montant)) + '<small>' + (co.paye ? 'payé' : co.prete_le ? 'à payer' : c.statut === 'ouverte' ? 'en cours' : 'à peser') + '</small>' : '—<small>' + (c.statut === 'ouverte' ? 'pas encore' : 'rien commandé') + '</small>') + '</span></li>';
        }).join('') + '</ul>';
        return h + '</div>';
      }
      var dernierLien = null; // { id, url }
      var menuOuvert = null;  // gourmet dont les autres actions sont affichées
      var recherche = '';     // texte tapé dans « Chercher un gourmet »
      var ajoutOuvert = false;
      var edition = null;     // id du gourmet en cours de modification
      var soldeOuvert = null; // id du gourmet dont on règle le solde hors appli
      // Commande pesée et pas encore payée : le solde hors appli s'y ajoute tout de suite
      function factureOuverte(g) {
        var l = cmdsG.filter(function (c) { var ca = campDe[c.campagne_id]; return c.gourmet_id === g.id && c.prete_le && !c.paye && ca && ca.statut !== 'terminee'; });
        l.sort(function (a, b) { return a.prete_le < b.prete_le ? 1 : -1; });
        return l[0] || null;
      }
      function texteSolde(g) {
        var f = factureOuverte(g), a = f ? Number(f.ajustement) || 0 : Number(g.solde) || 0;
        if (!a) return '';
        return (a > 0 ? 'Il vous doit ' : 'Vous lui devez ') + prix(Math.abs(a)) + (f ? ' (sur ' + (f.reference || 'sa facture') + ')' : ' (prochaine facture)');
      }
      function formSolde(g) {
        var f = factureOuverte(g), a = f ? Number(f.ajustement) || 0 : Number(g.solde) || 0, motif = f ? f.ajustement_motif : g.solde_motif;
        return '<form class="detail" id="form-solde" data-g="' + g.id + '"><p style="margin:0 0 8px"><b>Solde hors appli de ' + esc(g.prenom) + '</b><br><small>' +
          (f ? 'Il sera ajouté tout de suite à sa facture ' + esc(f.reference || '') + ' (pesée, pas encore payée). Pensez à « Relancer » dans Paiements pour lui renvoyer le nouveau montant.'
             : 'Il sera ajouté à sa prochaine facture, quand vous validerez la pesée de sa prochaine commande.') + '</small></p>' +
          '<div class="grille2"><div class="champ"><label for="s-sens">Sens</label><select id="s-sens">' +
          '<option value="1"' + (a >= 0 ? ' selected' : '') + '>Il me doit (ajouté à sa facture)</option>' +
          '<option value="-1"' + (a < 0 ? ' selected' : '') + '>Je lui dois (déduit de sa facture)</option></select></div>' +
          '<div class="champ"><label for="s-montant">Montant (€)</label><input id="s-montant" type="text" inputmode="decimal" value="' + (a ? String(Math.abs(a).toFixed(2)).replace('.', ',') : '') + '" placeholder="Ex. 12,50"></div></div>' +
          '<div class="champ"><label for="s-motif">Motif (affiché sur sa facture)</label><input id="s-motif" maxlength="120" value="' + esc(motif || '') + '" placeholder="Ex. reste de la commande d’octobre"></div>' +
          '<span style="display:flex;gap:6px;flex-wrap:wrap"><button class="btn" type="submit">Enregistrer</button>' +
          (a ? '<button class="btn clair rouge" type="button" id="solde-effacer">Effacer le solde</button>' : '') +
          '<button class="btn clair" type="button" id="solde-fermer">Fermer</button></span></form>';
      }
      function enregistrerSolde(g, montant, motif) {
        return api('rpc/regler_solde', { method: 'POST', body: { p_gourmet_id: g.id, p_montant: montant, p_motif: motif } }).then(function (r) {
          var f = factureOuverte(g);
          if (r.sur === 'commande' && f) { f.ajustement = montant; f.ajustement_motif = montant ? motif : null; if (r.montant != null) f.montant = r.montant; g.solde = 0; g.solde_motif = null; }
          else { g.solde = montant; g.solde_motif = montant ? motif : null; }
          soldeOuvert = null; dessiner();
          toast(!montant ? 'Solde de ' + esc(nomG(g)) + ' effacé' : r.sur === 'commande' ? 'Ajouté à la facture ' + esc(r.reference || '') + ' : ' + esc(prix(r.montant)) + ' à payer' : 'Noté : il sera ajouté à sa prochaine facture');
        }).catch(function (err) { toast('Erreur : ' + esc(err.message)); });
      }
      function dessiner() {
        // Le formulaire d'ajout reste replié : la liste des gourmets (souvent longue) passe devant
        var h = '<details class="carte ajout-g" id="ajout-zone"' + (ajoutOuvert ? ' open' : '') + '><summary>+ Ajouter un gourmet</summary><form id="ajout">' +
          '<div class="grille2"><div class="champ"><label for="g-prenom">Prénom</label><input id="g-prenom" required></div>' +
          '<div class="champ"><label for="g-nom">Nom</label><input id="g-nom" required style="text-transform:uppercase"></div></div>' +
          '<div class="champ"><label for="g-email">E-mail</label><input id="g-email" type="email" required></div>' +
          '<div class="champ"><label for="g-email2">Deuxième e-mail (facultatif)</label><input id="g-email2" type="email" placeholder="Ex. : l’adresse de son conjoint"><small>Les mails partent aux deux adresses.</small></div>' +
          '<div class="grille2"><div class="champ"><label for="g-tel">Téléphone (facultatif)</label><input id="g-tel" type="tel"></div>' +
          '<div class="champ"><label for="g-ville">Ville de livraison</label><input id="g-ville" list="villes"></div></div>' +
          '<datalist id="villes">' + points.map(function (p) { return '<option value="' + esc(p.ville) + '">'; }).join('') + '</datalist>' +
          '<button class="bouton" type="submit">Ajouter et créer son lien</button></form></details>';
        h = resumeCampagne() + h + carteAlerte();
        var q = sansAccents(recherche.trim());
        var vus = gs.filter(function (g) {
          if (filtreG !== 'tous') {
            if (filtreG === 'alerte') { if (!inactivite(g).alerte) return false; }
            else { var et = etatCampagne(g); if (!et || et.cle !== filtreG) return false; }
          }
          return !q || sansAccents([g.prenom, g.nom, g.email, g.email2, g.ville_habituelle, g.telephone].join(' ')).indexOf(q) >= 0;
        });
        h += '<div class="champ g-cherche"><label for="g-cherche">Chercher un gourmet</label>' +
          '<input id="g-cherche" type="search" value="' + esc(recherche) + '" placeholder="Nom, prénom, e-mail ou ville" autocomplete="off"></div>';
        h += '<h2 style="margin:8px 16px;font-size:17px">' + (q || filtreG !== 'tous' ? vus.length + ' résultat' + (vus.length > 1 ? 's' : '') + ' sur ' + gs.length
          : gs.filter(function (g) { return g.actif; }).length + ' gourmets actifs') + '</h2><div class="liste">';
        if (!vus.length) h += '<div class="ligne"><span class="txt">' + (q ? 'Personne ne correspond à « ' + esc(recherche) + ' ».' : 'Personne dans cette liste.') + '</span></div>';
        vus.forEach(function (g) {
          var ouvert = menuOuvert === g.id;
          var et = etatCampagne(g), ina = inactivite(g);
          h += '<div><div class="ligne g-ligne"' + (g.actif ? '' : ' style="opacity:.55"') + '><span class="txt"><b>' + esc(nomG(g)) + (g.actif ? '' : ' (inactif)') + '</b>' +
            ((et && et.html) || ina.alerte ? '<span class="g-etats">' + (et ? et.html : '') + (ina.alerte ? '<span class="g-etat alerte">⚠️ ' + esc(ina.alerte) + '</span>' : '') + '</span>' : '') +
            '<small>' + esc([g.email, g.email2, g.ville_habituelle].filter(Boolean).join(' · ')) + '<br>' + (g.jeton_cree_le ? 'Lien créé le ' + esc(dateCourte(g.jeton_cree_le)) : 'Pas encore de lien') +
            (texteSolde(g) ? '<br><b style="color:#8A5A00">Solde hors appli : ' + esc(texteSolde(g)) + '</b>' : '') + '</small></span>' +
            '<span class="g-actions">' +
            (g.actif ? '<button class="btn petit" type="button" data-bon="' + g.id + '">' + (et && et.cle === 'oui' ? 'Sa commande' : 'Commander') + '</button>' : '') +
            '<button class="btn clair petit g-plus" type="button" data-menu="' + g.id + '" aria-expanded="' + ouvert + '" aria-label="Autres actions pour ' + esc(nomG(g)) + '">' + (ouvert ? '×' : '⋯') + '</button></span></div>';
          if (ouvert) {
            h += '<div class="g-menu">' +
              (g.actif ? '<button type="button" data-envoyer="' + g.id + '">Envoyer le lien par mail</button>' +
                (g.jeton && window.FJP_WA ? window.FJP_WA.bouton(g.telephone, window.FJP_WA.messages.lien(g, campagne), 'Envoyer le lien par WhatsApp', 'g-wa') : '') +
                (g.jeton ? '<button type="button" data-voir="' + g.id + '">Voir le lien</button>' : '') +
                '<button type="button" data-lien="' + g.id + '">' + (g.jeton_cree_le ? 'Nouveau lien' : 'Créer le lien') + '</button>' : '') +
              '<button type="button" data-histo="' + g.id + '">' + (histo === g.id ? 'Fermer l’historique' : 'Historique') + '</button>' +
              '<button type="button" data-modifier="' + g.id + '">Modifier</button>' +
              '<button type="button" data-solde="' + g.id + '">Solde hors appli</button>' +
              '<button type="button" class="' + (g.actif ? 'rouge' : '') + '" data-actif="' + g.id + '">' + (g.actif ? 'Désactiver' : 'Réactiver') + '</button></div>';
          }
          if (histo === g.id) h += historique(g);
          if (soldeOuvert === g.id) h += formSolde(g);
          if (edition === g.id) {
            h += '<form class="detail" id="form-modif">' +
              '<div class="grille2"><div class="champ"><label for="m-prenom">Prénom</label><input id="m-prenom" required value="' + esc(g.prenom) + '"></div>' +
              '<div class="champ"><label for="m-nom">Nom</label><input id="m-nom" required style="text-transform:uppercase" value="' + esc(g.nom) + '"></div></div>' +
              '<div class="champ"><label for="m-email">E-mail</label><input id="m-email" type="email" required value="' + esc(g.email) + '"></div>' +
              '<div class="champ"><label for="m-email2">Deuxième e-mail (facultatif)</label><input id="m-email2" type="email" value="' + esc(g.email2 || '') + '"><small>Les mails partent aux deux adresses.</small></div>' +
              '<div class="grille2"><div class="champ"><label for="m-tel">Téléphone (facultatif)</label><input id="m-tel" type="tel" value="' + esc(g.telephone || '') + '"></div>' +
              '<div class="champ"><label for="m-ville">Ville de livraison</label><input id="m-ville" list="villes" value="' + esc(g.ville_habituelle || '') + '"></div></div>' +
              '<span style="display:flex;gap:6px;flex-wrap:wrap"><button class="btn" type="submit">Enregistrer</button>' +
              '<button class="btn clair" type="button" id="annuler-modif">Annuler</button></span></form>';
          }
          if (dernierLien && dernierLien.id === g.id) {
            var sujet = 'Votre lien pour commander les fromages';
            var corps = 'Bonjour ' + g.prenom + ',\n\nVoici votre lien personnel pour passer vos commandes de fromages :\n' + dernierLien.url +
              '\n\nGardez-le précieusement (par exemple en favori) : il servira pour toutes les prochaines commandes. Ne le partagez pas, il est à votre nom.\n\nAmitié,\nJP';
            h += '<div class="detail"><p style="margin:0 0 4px"><b>Lien de ' + esc(g.prenom) + '</b> :</p><div class="lien-box" id="lien-txt">' + esc(dernierLien.url) + '</div>' +
              '<span style="display:flex;gap:6px;flex-wrap:wrap"><button class="btn" type="button" id="copier-lien">Copier le lien</button>' +
              '<a class="btn clair" style="display:inline-flex;align-items:center;text-decoration:none" href="mailto:' + encodeURIComponent(g.email) + '?subject=' + encodeURIComponent(sujet) + '&body=' + encodeURIComponent(corps) + '">Préparer le mail</a></span></div>';
          }
          h += '</div>';
        });
        h += '</div>';
        app.innerHTML = h;
        document.getElementById('ajout-zone').ontoggle = function (e) { ajoutOuvert = e.target.open; if (ajoutOuvert) document.getElementById('g-prenom').focus(); };
        var cherche = document.getElementById('g-cherche');
        cherche.oninput = function () {
          recherche = cherche.value; menuOuvert = null;
          var pos = cherche.selectionStart; dessiner();
          var n = document.getElementById('g-cherche'); n.focus(); n.setSelectionRange(pos, pos);
        };
        document.getElementById('ajout').onsubmit = function (e) {
          e.preventDefault();
          var b = e.target.querySelector('button'); b.disabled = true;
          var corpsG = {
            prenom: document.getElementById('g-prenom').value.trim(), nom: document.getElementById('g-nom').value.trim().toUpperCase(),
            email: document.getElementById('g-email').value.trim().toLowerCase(),
            email2: document.getElementById('g-email2').value.trim().toLowerCase() || null,
            telephone: document.getElementById('g-tel').value.trim() || null, ville_habituelle: document.getElementById('g-ville').value.trim() || null
          };
          api('gourmets', { method: 'POST', body: corpsG }).then(function (r) {
            var g = r[0]; gs.push(g); ajoutOuvert = false; return creerLien(g);
          }).catch(function (err) {
            b.disabled = false;
            toast(/duplicate|unique/i.test(err.message) ? 'Cette adresse e-mail est déjà enregistrée.' : 'Erreur : ' + esc(err.message));
          });
        };
        var fsol = document.getElementById('form-solde');
        if (fsol) fsol.onsubmit = function (e) {
          e.preventDefault();
          var gS = gs.filter(function (x) { return x.id === fsol.dataset.g; })[0];
          var v = Number(String(document.getElementById('s-montant').value).replace(/\s/g, '').replace(',', '.'));
          if (!isFinite(v) || v < 0) { toast('Montant incorrect'); return; }
          var signe = Number(document.getElementById('s-sens').value);
          fsol.querySelector('button[type="submit"]').disabled = true;
          enregistrerSolde(gS, Math.round(v * 100) / 100 * signe, document.getElementById('s-motif').value.trim());
        };
        var fm = document.getElementById('form-modif');
        if (fm) {
          fm.querySelector('#m-prenom').focus();
          fm.onsubmit = function (e) {
            e.preventDefault();
            var gm = gs.filter(function (x) { return x.id === edition; })[0];
            var bm = fm.querySelector('button[type="submit"]'); bm.disabled = true;
            var corpsM = {
              prenom: document.getElementById('m-prenom').value.trim(), nom: document.getElementById('m-nom').value.trim().toUpperCase(),
              email: document.getElementById('m-email').value.trim().toLowerCase(),
              email2: document.getElementById('m-email2').value.trim().toLowerCase() || null,
              telephone: document.getElementById('m-tel').value.trim() || null, ville_habituelle: document.getElementById('m-ville').value.trim() || null
            };
            api('gourmets?id=eq.' + gm.id, { method: 'PATCH', body: corpsM }).then(function () {
              Object.assign(gm, corpsM); edition = null; dessiner(); toast('Fiche de ' + esc(nomG(gm)) + ' enregistrée');
            }).catch(function (err) {
              bm.disabled = false;
              toast(/duplicate|unique/i.test(err.message) ? 'Cette adresse e-mail est déjà utilisée par un autre gourmet.' : 'Erreur : ' + esc(err.message));
            });
          };
        }
      }
      function creerLien(g) {
        return api('rpc/creer_lien_gourmet', { method: 'POST', body: { p_gourmet_id: g.id } }).then(function (jeton) {
          g.jeton_cree_le = new Date().toISOString(); g.jeton = jeton;
          var base = location.href.replace(/admin\/.*$/, '');
          dernierLien = { id: g.id, url: base + '?k=' + encodeURIComponent(jeton) };
          gs.sort(function (a, b) { return (b.actif - a.actif) || a.nom.localeCompare(b.nom); });
          dessiner();
          var d = document.getElementById('lien-txt'); if (d) d.scrollIntoView({ block: 'center' });
        });
      }
      dessiner();
      app.onclick = function (e) {
        var fg = e.target.closest('[data-filtre-g]');
        if (fg) { filtreG = fg.dataset.filtreG; menuOuvert = null; dessiner(); return; }
        var hi = e.target.closest('[data-histo]');
        if (hi) { histo = histo === hi.dataset.histo ? null : hi.dataset.histo; dessiner(); return; }
        if (e.target.id === 'al-enr') {
          var lireN = function (id) { var v = parseInt(document.getElementById(id).value, 10); return v > 0 ? v : null; };
          var corpsA = { alerte_mois: lireN('al-mois'), alerte_campagnes: lireN('al-camp') };
          e.target.disabled = true;
          api('reglages?id=eq.1', { method: 'PATCH', body: corpsA }).then(function () {
            alerte = corpsA; dessiner();
            var n = gs.filter(function (g) { return inactivite(g).alerte; }).length;
            toast(corpsA.alerte_mois || corpsA.alerte_campagnes ? 'Alerte enregistrée : ' + n + ' gourmet' + (n > 1 ? 's' : '') + ' signalé' + (n > 1 ? 's' : '') : 'Alerte désactivée');
          }).catch(function (err) { e.target.disabled = false; toast('Erreur : ' + esc(err.message)); });
          return;
        }
        var l = e.target.closest('[data-lien]');
        if (l) {
          var g = gs.filter(function (x) { return x.id === l.dataset.lien; })[0];
          if (g.jeton_cree_le && !window.confirm('Créer un nouveau lien pour ' + nomG(g) + ' ? L’ancien lien ne fonctionnera plus.')) return;
          creerLien(g).catch(function (err) { toast('Erreur : ' + esc(err.message)); });
          return;
        }
        var en = e.target.closest('[data-envoyer]');
        if (en) {
          var ge = gs.filter(function (x) { return x.id === en.dataset.envoyer; })[0];
          if (!window.confirm('Envoyer à ' + nomG(ge) + ' (' + [ge.email, ge.email2].filter(Boolean).join(' et ') + ') le mail avec son lien personnel ?')) return;
          en.disabled = true;
          api('rpc/envoyer_lien', { method: 'POST', body: { p_gourmet_id: ge.id } }).then(function () { ge.jeton = ge.jeton || 'x'; ge.jeton_cree_le = ge.jeton_cree_le || new Date().toISOString(); toast('Mail envoyé à ' + esc([ge.email, ge.email2].filter(Boolean).join(' et '))); return api('gourmets?select=jeton&id=eq.' + ge.id); })
            .then(function (l) { if (l && l[0]) ge.jeton = l[0].jeton; dessiner(); }).catch(function (err) { en.disabled = false; toast('Erreur : ' + esc(err.message)); });
          return;
        }
        var vo = e.target.closest('[data-voir]');
        if (vo) {
          var gv = gs.filter(function (x) { return x.id === vo.dataset.voir; })[0];
          dernierLien = { id: gv.id, url: location.href.replace(/admin\/.*$/, '') + '?k=' + encodeURIComponent(gv.jeton) };
          dessiner(); return;
        }
        var bo = e.target.closest('[data-bon]');
        if (bo && window.FJP_OUVRIR_BON) {
          var gb = gs.filter(function (x) { return x.id === bo.dataset.bon; })[0];
          // Pas encore de lien : on le crée (sans mail) pour pouvoir remplir son bon
          (gb.jeton ? Promise.resolve(gb.jeton) : api('rpc/creer_lien_gourmet', { method: 'POST', body: { p_gourmet_id: gb.id } }).then(function (j) {
            gb.jeton = j; gb.jeton_cree_le = new Date().toISOString(); return j;
          })).then(function (j) { window.FJP_OUVRIR_BON(j, 'Commande de ' + nomG(gb), 'gourmets'); })
            .catch(function (err) { toast('Erreur : ' + esc(err.message)); });
          return;
        }
        var me = e.target.closest('[data-menu]');
        if (me) { menuOuvert = menuOuvert === me.dataset.menu ? null : me.dataset.menu; dessiner(); return; }
        var so = e.target.closest('[data-solde]');
        if (so) { soldeOuvert = soldeOuvert === so.dataset.solde ? null : so.dataset.solde; menuOuvert = null; dessiner(); var fs0 = document.getElementById('s-montant'); if (fs0) fs0.focus(); return; }
        if (e.target.id === 'solde-fermer') { soldeOuvert = null; dessiner(); return; }
        if (e.target.id === 'solde-effacer') {
          var gx = gs.filter(function (x) { return x.id === soldeOuvert; })[0];
          if (gx && window.confirm('Effacer le solde hors appli de ' + nomG(gx) + ' ?')) { e.target.disabled = true; enregistrerSolde(gx, 0, null); }
          return;
        }
        var mo = e.target.closest('[data-modifier]');
        if (mo) { edition = edition === mo.dataset.modifier ? null : mo.dataset.modifier; dernierLien = null; dessiner(); return; }
        if (e.target.id === 'annuler-modif') { edition = null; dessiner(); return; }
        var a = e.target.closest('[data-actif]');
        if (a) {
          var g2 = gs.filter(function (x) { return x.id === a.dataset.actif; })[0];
          api('gourmets?id=eq.' + g2.id, { method: 'PATCH', body: { actif: !g2.actif } }).then(function () { g2.actif = !g2.actif; dessiner(); })
            .catch(function (err) { toast('Erreur : ' + esc(err.message)); });
          return;
        }
        if (e.target.id === 'copier-lien') {
          var t = document.getElementById('lien-txt').textContent;
          if (navigator.clipboard) navigator.clipboard.writeText(t).then(function () { toast('Lien copié'); });
        }
      };
    });
  }

  // ---------- Bon de commande pour la ferme ----------
  var fermeChoisie = null; // ferme dont le bon est affiché
  function vueFerme() {
    if (!campagne) { sansCampagne(); return; }
    // Présentation du bon, choisie pour chaque campagne et chaque ferme (gardée sur l'appareil) :
    // « par produit » (habituel, sans les noms des gourmets) ou « par gourmet » (une liste par gourmet)
    function cleMode(fid) { return 'fjp_bon_mode_' + campagne.id + '_' + fid; }
    function modeDe(fid) { try { return localStorage.getItem(cleMode(fid)) === 'gourmet' ? 'gourmet' : 'produit'; } catch (e) { return 'produit'; } }
    return Promise.all([
      api('totaux_ferme?campagne_id=eq.' + campagne.id + '&order=ferme_ordre,categorie_ordre,offre_ordre,portion_ordre'),
      api('fermes?select=*&order=ordre,id'),
      api('reglages?id=eq.1&select=*').catch(function () { return []; }),
      api('commandes?select=id,gourmet:gourmets(prenom,nom),' +
        'lignes(quantite,retiree,portion:portions(libelle,mode,ordre,offre:offres(ordre,produit:produits(nom,ferme_id,categorie:categories(ordre)))))' +
        '&campagne_id=eq.' + campagne.id + '&statut=eq.validee').catch(function () { return []; })
    ]).then(function (res) {
      var tous = res[0], fermes = res[1], reg = res[2][0] || {}, cmds = res[3];
      // Le bon est celui de la ferme de la campagne (au cas où des produits d'une autre ferme y seraient, un bouton par ferme)
      var avec = {}; tous.forEach(function (r) { avec[r.ferme_id] = (avec[r.ferme_id] || 0) + 1; });
      fermes = fermes.filter(function (f) { return f.id === campagne.ferme_id || avec[f.id]; });
      if (!fermes.some(function (f) { return f.id === fermeChoisie; }) || !avec[fermeChoisie]) fermeChoisie = campagne.ferme_id;
      var ferme = fermes.filter(function (f) { return f.id === fermeChoisie; })[0] || {};
      var mode = modeDe(fermeChoisie);
      var rows = tous.filter(function (r) { return r.ferme_id === fermeChoisie; });
      var cats = [], parCat = {};
      rows.forEach(function (r) {
        if (!parCat[r.categorie]) { parCat[r.categorie] = { nom: r.categorie, produits: [], parProd: {} }; cats.push(parCat[r.categorie]); }
        var c = parCat[r.categorie];
        if (!c.parProd[r.produit]) { c.parProd[r.produit] = { nom: r.produit, lignes: [], details: [], poids: 0, pieces: 0, coupe: false }; c.produits.push(c.parProd[r.produit]); }
        var p = c.parProd[r.produit];
        p.lignes.push({ portion: r.portion, quantite: r.quantite, mode: r.mode });
        p.poids += r.poids_total_g;
        if (r.mode === 'coupe') p.coupe = true;
      });
      // Pièces vendues entières ou en moitiés (ex. St-Nectaire) : une ligne par affinage (4, 6, 8 semaines…),
      // le tout compté en entiers pour la ferme (deux demis = un entier, un seul demi indiqué si leur nombre est impair).
      var MOITIE = /moitié|moitie|demi|½/i;
      function affinage(libelle) {
        return libelle.replace(/(saint|st)[\s-]*nectaire/ig, '').replace(/moitiés?|moities?|demis?|½|entiers?|entières?/ig, '')
          .replace(/\s*·\s*/g, ' ').replace(/\s+/g, ' ').replace(/^[\s·,-]+|[\s·,-]+$/g, '') || 'entier';
      }
      function nb(n) { return String(n).replace('.', ','); }
      cats.forEach(function (c) {
        var produits = [];
        c.produits.forEach(function (p) {
          var aMoities = p.lignes.some(function (l) { return l.mode !== 'coupe' && MOITIE.test(l.portion); });
          if (!aMoities) {
            p.lignes.forEach(function (l) { p.pieces += l.quantite; p.details.push(esc(l.quantite + ' × ' + l.portion)); });
            produits.push(p);
            return;
          }
          var parAff = {}, ordre = [];
          p.lignes.forEach(function (l) {
            var a = affinage(l.portion);
            if (!parAff[a]) { parAff[a] = { entiers: 0, demis: 0 }; ordre.push(a); }
            if (MOITIE.test(l.portion)) parAff[a].demis += l.quantite; else parAff[a].entiers += l.quantite;
          });
          ordre.forEach(function (a) {
            // Deux demis = un entier ; un seul demi affiché si le nombre de demis est impair (JP ajuste lui-même)
            var x = parAff[a], ent = x.entiers + Math.floor(x.demis / 2), reste = x.demis % 2;
            var txt = (ent || !reste ? ent + ' entier' + (ent > 1 ? 's' : '') : '') + (ent && reste ? ' + ' : '') + (reste ? '1 demi' : '');
            produits.push({ nom: p.nom + (a !== 'entier' ? ' — ' + a : ''), coupe: false, poids: 0, pieces: ent + reste / 2,
              details: [esc(txt)], totalTxt: txt });
          });
        });
        c.produits = produits;
      });
      // Ferme d'une seule rubrique (ex. Ferme de la Treille, que des chèvres) : chaque produit devient un titre,
      // avec une ligne par affinage (Normal, Moelleux, Sec…), comme les St-Nectaire de l'autre ferme.
      if (cats.length === 1 && !cats[0].produits.some(function (p) { return p.coupe || p.totalTxt; })) {
        cats = cats[0].produits.map(function (p) {
          return { nom: p.nom, produits: p.lignes.map(function (l) {
            return { nom: p.nom + ' — ' + l.portion, coupe: false, pieces: l.quantite, details: [esc(l.quantite + ' × ' + l.portion)] };
          }) };
        });
      }
      var h = '';
      if (fermes.length > 1) {
        h += '<div class="filtres non-imprime" style="margin-top:16px">' + fermes.map(function (f) {
          return '<button type="button" data-ferme="' + f.id + '" aria-pressed="' + (f.id === fermeChoisie) + '">' + esc(f.nom) + (avec[f.id] ? '' : ' (rien)') + '</button>';
        }).join('') + '</div>';
      }
      h += '<div class="carte"><div style="display:flex;align-items:center;gap:10px;margin-bottom:12px"><div style="flex-grow:1"><h1 style="margin:0">Bon de commande' + (ferme.nom ? ' — ' + esc(ferme.nom) : '') + '</h1>' +
        (ferme.contact ? '<div style="white-space:pre-line">' + esc(ferme.contact) + '</div>' : '') +
        '<div style="color:var(--texte-doux)">' + esc(campagne.nom) + (campagne.livraison ? ' · livraison souhaitée le ' + esc(dateCourte(campagne.livraison)) : '') + '</div></div>' +
        '<button class="btn non-imprime" type="button" id="imprimer">Imprimer / PDF</button></div>';
      h += '<div class="filtres non-imprime" style="margin:0 0 12px">' +
        '<button type="button" data-mode-bon="produit" aria-pressed="' + (mode === 'produit') + '">Par produit</button>' +
        '<button type="button" data-mode-bon="gourmet" aria-pressed="' + (mode === 'gourmet') + '">Par gourmet</button></div>';
      if (campagne.statut === 'ouverte') h += '<p class="bandeau attention non-imprime" style="margin:0 0 12px">La campagne est encore ouverte : ce bon peut encore changer jusqu’à la clôture.</p>';
      if (rows.length && mode === 'gourmet') h += bonParGourmet();
      else if (!rows.length) h += '<p>Aucune commande pour ' + (ferme.nom ? 'la ' + esc(ferme.nom.replace(/^la /i, '')) : 'l’instant') + '.</p>';
      else {
        h += '<table class="bon"><thead><tr><th>Produit</th><th>Détail</th><th style="text-align:right">Total</th></tr></thead><tbody>';
        cats.forEach(function (c) {
          // Groupe de fromages à la coupe (ex. Cantal, Salers et Comté) : une seule fois la demande à la ferme, sur la ligne du groupe
          var aCouper = c.produits.some(function (p) { return p.coupe; });
          h += '<tr class="cat"><td colspan="3">' + esc(c.nom) +
            (aCouper ? '<span style="color:#C62828;font-weight:800;margin-left:10px">Mettre le prix ainsi que le poids sur chaque morceau. Merci d’avance.</span>' : '') + '</td></tr>';
          c.produits.forEach(function (p) {
            h += '<tr><td>' + esc(p.nom) + '</td><td>' + p.details.join('<br>') + '</td><td class="n">' + (p.coupe ? esc(kg(p.poids)) : (p.totalTxt ? esc(p.totalTxt) : p.pieces + ' pièce' + (p.pieces > 1 ? 's' : ''))) + '</td></tr>';
          });
        });
        h += '</tbody></table>';
        // Ces deux phrases ne servent que pour les produits à la coupe (pas pour une ferme qui ne vend que des pièces, comme la Ferme de la Treille)
        if (rows.some(function (r) { return r.mode === 'coupe'; })) h += '<p class="une-ligne" style="font-size:15.5px;font-weight:700;color:var(--texte);margin-top:14px;line-height:1.4">Chaque morceau « à la coupe » est préparé séparément (ex. 6 × 500 g = six morceaux de 500 g).</p>';
      }
      // Coordonnées de JP, bien visibles en bas du bon (aussi à l'impression)
      // (modifiables dans « Réglages » ; valeurs d'origine si la base n'a pas encore ces réglages)
      var bonNom = reg.bon_nom || 'M. THIOU Jean-Paul', bonTel = reg.bon_telephone || '06 83 87 31 69';
      var bonAdr = reg.bon_adresse != null ? reg.bon_adresse : 'THIOU Jean-Paul\n5 rue du Pré Brochet, lieu-dit « Limon »\n86120 Curçay-sur-Dive';
      var bonSig = reg.bon_signature != null ? reg.bon_signature : 'Amitié,\nJP THIOU';
      function lignesBr(t) { return esc(t).replace(/\n/g, '<br>'); }
      h += '<div style="margin-top:18px;border:2px solid #0B6E78;border-radius:14px;padding:14px 16px;background:#F3FAFA;page-break-inside:avoid">' +
        '<p style="margin:0 0 10px;font-size:15px">Si vous avez des soucis avec cette commande, voici mes coordonnées :<br>' +
        '<b style="font-size:17px">' + esc(bonNom) + '</b>' + (bonTel ? ' au <b style="font-size:17px;white-space:nowrap">' + esc(bonTel) + '</b>' : '') + '</p>' +
        (bonAdr.trim() ? '<p style="margin:0 0 10px;font-size:15px"><b>Adresse de livraison :</b><br>' + lignesBr(bonAdr.trim()) + '</p>' : '') +
        (bonSig.trim() ? '<p style="margin:0;font-size:16px;font-weight:700">' + lignesBr(bonSig.trim()) + '</p>' : '') + '</div>';
      h += '</div>';
      app.innerHTML = h;
      // Titre du document = nom du fichier PDF proposé à l'enregistrement
      var b = document.getElementById('imprimer'); if (b) b.onclick = function () {
        var t = document.title; document.title = 'Bon de commande' + (ferme.nom ? ' - ' + ferme.nom : '') + ' - ' + campagne.nom;
        window.print(); setTimeout(function () { document.title = t; }, 1000);
      };
      app.onclick = function (e) {
        var f = e.target.closest('[data-ferme]');
        if (f) { fermeChoisie = Number(f.dataset.ferme); aller('ferme'); return; }
        var m = e.target.closest('[data-mode-bon]');
        if (m) { try { localStorage.setItem(cleMode(fermeChoisie), m.dataset.modeBon); } catch (err) {} aller('ferme'); }
      };

      // Bon « par gourmet » : pour chaque gourmet (par ordre alphabétique), ses produits de cette ferme
      // avec la quantité et la portion ou l'affinage (normale, moelleuse, sèche…)
      function bonParGourmet() {
        function nomPrenom(g) {
          var n = String(g.nom || '').toLowerCase().replace(/(^|[\s-])(\S)/g, function (x, a, b) { return a + b.toUpperCase(); });
          return (n + ' ' + (g.prenom || '')).trim();
        }
        var liste = cmds.map(function (c) {
          var ls = (c.lignes || []).filter(function (l) { return !l.retiree && l.portion && l.portion.offre.produit.ferme_id === fermeChoisie; });
          ls.sort(function (a, b) {
            var pa = a.portion, pb = b.portion;
            return ((pa.offre.produit.categorie || {}).ordre || 0) - ((pb.offre.produit.categorie || {}).ordre || 0) ||
              pa.offre.ordre - pb.offre.ordre || pa.ordre - pb.ordre;
          });
          return { nom: nomPrenom(c.gourmet || {}), lignes: ls };
        }).filter(function (x) { return x.lignes.length; });
        liste.sort(function (a, b) { return a.nom.localeCompare(b.nom, 'fr'); });
        var coupe = liste.some(function (x) { return x.lignes.some(function (l) { return l.portion.mode === 'coupe'; }); });
        var t = '';
        if (coupe) t += '<p style="color:#C62828;font-weight:800;margin:0 0 10px">Mettre le prix ainsi que le poids sur chaque morceau. Merci d’avance.</p>';
        t += '<table class="bon par-gourmet">';
        liste.forEach(function (x) {
          // Un bloc par gourmet, jamais coupé entre deux pages
          t += '<tbody style="break-inside:avoid;page-break-inside:avoid"><tr class="cat"><td colspan="2">' + esc(x.nom) + '</td></tr>';
          x.lignes.forEach(function (l) {
            t += '<tr><td style="padding-left:22px">' + esc(l.quantite + ' × ' + l.portion.offre.produit.nom) + '</td><td>' + esc(l.portion.libelle) + '</td></tr>';
          });
          t += '</tbody>';
        });
        t += '</table>';
        t += '<p style="margin-top:10px;color:var(--texte-doux)" class="non-imprime">' + liste.length + ' gourmet' + (liste.length > 1 ? 's' : '') + '.</p>';
        return t;
      }
    });
  }

  // ---------- Réglages ----------
  function vueReglages() {
    return Promise.all([
      api('reglages?id=eq.1&select=*'),
      api('rpc/liste_admins', { method: 'POST', body: {} }).catch(function () { return null; })
    ]).then(function (rr) {
      var r = rr[0][0] || {}, admins = rr[1];
      var aBon = 'bon_nom' in r; // colonnes présentes dans la base
      function champ(id, label, val, aide, zone) {
        return '<div class="champ"><label for="' + id + '">' + label + '</label>' +
          (zone ? '<textarea id="' + id + '" rows="3">' + esc(val || '') + '</textarea>' : '<input id="' + id + '" value="' + esc(val == null ? '' : val) + '">') +
          (aide ? '<small>' + aide + '</small>' : '') + '</div>';
      }
      var h = '<form class="carte" id="form-reglages"><h1 style="font-size:20px">Réglages</h1>' +
        champ('r-titulaire', 'Titulaire du compte', r.titulaire) +
        '<div class="champ"><label for="r-iban">IBAN (affiché aux gourmets pour le virement)</label><input id="r-iban" value="' + esc(r.iban || '') + '" autocomplete="off" spellcheck="false"></div>' +
        champ('r-signature', 'Signature des messages', r.signature) +
        '<div class="champ"><label for="r-taux">Frais de livraison par défaut (€ par kg)</label><input id="r-taux" type="number" step="0.01" min="0" value="' + esc(r.taux_transport_kg) + '"><small>Pour les campagnes sans tarif propre. Le tarif vraiment appliqué à une campagne se voit et se change dans « Campagnes ».</small></div>';
      if (aBon) {
        h += '<h2 style="font-size:17px;margin:22px 0 4px">Bas du bon pour la ferme</h2>' +
          '<p style="margin:0 0 10px;font-size:14px;color:var(--texte-doux)">Vos coordonnées, imprimées en bas de chaque bon de commande envoyé à la ferme.</p>' +
          champ('r-bon-nom', 'Nom', r.bon_nom, 'Ex. M. DUPONT Jean') +
          champ('r-bon-tel', 'Téléphone', r.bon_telephone) +
          champ('r-bon-adr', 'Adresse de livraison', r.bon_adresse, 'Une ligne par ligne d’adresse. Laisser vide pour ne pas l’imprimer.', true) +
          champ('r-bon-sig', 'Signature', r.bon_signature, 'Ex. « Amitié, » puis votre nom à la ligne.', true);
      }
      h += '<button class="bouton" type="submit">Enregistrer</button></form>';
      // Admins : les personnes qui ont accès à cette appli
      if (admins) {
        h += '<section class="carte" id="admins"><h2 style="font-size:18px;margin:0 0 6px">Admins</h2>' +
          '<p style="margin:0 0 10px;font-size:14px;color:var(--texte-doux)">Les personnes qui peuvent se connecter à cette appli et tout gérer.</p><div>' +
          admins.map(function (a) {
            return '<div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;padding:10px 0;border-bottom:1px solid var(--bord, #E5E9EA)"><div style="flex:1 1 180px"><b>' + esc(a.nom || '') + '</b>' + (a.moi ? ' (vous)' : '') +
              '<div style="font-size:14px;color:var(--texte-doux)">' + esc(a.email || '') + '</div></div>' +
              (a.moi ? '' : '<button class="btn petit clair" type="button" data-retirer-admin="' + a.user_id + '" data-nom="' + esc(a.nom || a.email || '') + '">Retirer</button>') + '</div>';
          }).join('') + '</div>' +
          '<form id="form-admin" style="margin-top:14px"><h3 style="font-size:16px;margin:0 0 8px">Ajouter un admin</h3>' +
          champ('ad-nom', 'Prénom (ou nom)', '') +
          '<div class="champ"><label for="ad-email">E-mail de connexion</label><input id="ad-email" type="email" autocomplete="off"></div>' +
          '<div class="champ"><label for="ad-mdp">Mot de passe provisoire (8 caractères au moins)</label><input id="ad-mdp" type="text" autocomplete="new-password" spellcheck="false">' +
          '<small>Donnez-le à la personne : elle le changera ensuite ici, dans « Mon mot de passe ». Si elle a déjà un compte, son mot de passe ne change pas.</small></div>' +
          '<button class="btn" type="submit">Ajouter</button></form></section>';
      }
      // Changer son propre mot de passe
      h += '<form class="carte" id="form-mdp"><h2 style="font-size:18px;margin:0 0 6px">Mon mot de passe</h2>' +
        '<div class="champ"><label for="mdp1">Nouveau mot de passe (8 caractères au moins)</label><input id="mdp1" type="password" autocomplete="new-password"></div>' +
        '<div class="champ"><label for="mdp2">Le même, une deuxième fois</label><input id="mdp2" type="password" autocomplete="new-password"></div>' +
        '<button class="btn" type="submit">Changer mon mot de passe</button></form>';
      app.innerHTML = h;

      document.getElementById('form-reglages').onsubmit = function (e) {
        e.preventDefault();
        var corps = {
          titulaire: document.getElementById('r-titulaire').value.trim() || null,
          iban: document.getElementById('r-iban').value.replace(/\s+/g, ' ').trim().toUpperCase() || null,
          signature: document.getElementById('r-signature').value.trim() || 'Amitié JP',
          taux_transport_kg: Number(document.getElementById('r-taux').value) || 0
        };
        if (aBon) {
          corps.bon_nom = document.getElementById('r-bon-nom').value.trim() || null;
          corps.bon_telephone = document.getElementById('r-bon-tel').value.trim();
          corps.bon_adresse = document.getElementById('r-bon-adr').value.trim();
          corps.bon_signature = document.getElementById('r-bon-sig').value.trim();
        }
        api('reglages?id=eq.1', { method: 'PATCH', body: corps }).then(function () { if (window.FJP_WA) window.FJP_WA.oublier(); toast('Réglages enregistrés'); })
          .catch(function (err) { toast('Erreur : ' + esc(err.message)); });
      };
      var fa = document.getElementById('form-admin');
      if (fa) fa.onsubmit = function (e) {
        e.preventDefault();
        var nom = document.getElementById('ad-nom').value.trim(), email = document.getElementById('ad-email').value.trim(), mdp = document.getElementById('ad-mdp').value;
        api('rpc/ajouter_admin', { method: 'POST', body: { p_email: email, p_nom: nom, p_mdp: mdp } }).then(function (x) {
          var err = x && x.erreur;
          if (err) { toast({ email: 'E-mail incorrect.', nom: 'Indiquez un prénom ou un nom.', mdp: 'Mot de passe provisoire trop court (8 caractères au moins).', deja: 'Cette personne est déjà admin.' }[err] || 'Erreur : ' + esc(err)); return; }
          toast(esc(nom) + ' est maintenant admin' + (x.nouveau_compte ? ' : donnez-lui son e-mail et son mot de passe provisoire' : ' (avec son mot de passe habituel)'));
          aller('reglages');
        }).catch(function (err) { toast('Erreur : ' + esc(err.message)); });
      };
      app.onclick = function (e) {
        var b = e.target.closest('[data-retirer-admin]');
        if (!b) return;
        if (!window.confirm('Retirer ' + b.dataset.nom + ' des admins ? Cette personne ne pourra plus utiliser l’appli.')) return;
        api('rpc/retirer_admin', { method: 'POST', body: { p_user_id: b.dataset.retirerAdmin } }).then(function () { toast('Admin retiré'); aller('reglages'); })
          .catch(function (err) { toast('Erreur : ' + esc(err.message)); });
      };
      document.getElementById('form-mdp').onsubmit = function (e) {
        e.preventDefault();
        var m1 = document.getElementById('mdp1').value, m2 = document.getElementById('mdp2').value;
        if (m1.length < 8) { toast('8 caractères au moins.'); return; }
        if (m1 !== m2) { toast('Les deux mots de passe ne sont pas les mêmes.'); return; }
        jetonValide().then(function () {
          return fetch(C.supabaseUrl + '/auth/v1/user', { method: 'PUT',
            headers: { 'apikey': C.supabaseKey, 'Authorization': 'Bearer ' + session.access_token, 'Content-Type': 'application/json' },
            body: JSON.stringify({ password: m1 }) });
        }).then(function (rep) {
          if (!rep.ok) return rep.json().then(function (j) { throw new Error(j.msg || j.message || j.error_description || 'refusé'); });
          document.getElementById('mdp1').value = document.getElementById('mdp2').value = '';
          toast('Mot de passe changé');
        }).catch(function (err) { toast('Erreur : ' + esc(err.message)); });
      };
    });
  }

  // Outils partagés avec les autres fichiers de l'appli (ex. admin-produits.js)
  window.FJP = { api: api, esc: esc, prix: prix, toast: toast, kg: kg, app: app, nomG: nomG, aller: aller,
    // Pour le bon de commande ouvert dans l'appli : appels à la base en tant qu'admin
    jetonAdmin: function () { return jetonValide().then(function () { return session.access_token; }); },
    campagne: function () { return campagne; }, campagnes: function () { return campagnes; }, points: function () { return points; },
    recharger: function (msg) { aller(vueCourante); if (msg) toast(msg); return Promise.resolve(); } };

  // ---------- Démarrage ----------
  function demarrer() {
    if (!session) { afficherConnexion(); return; }
    api('rpc/est_admin', { method: 'POST', body: {} }).then(function (ok) {
      if (!ok) { deconnexion(); afficherConnexion('Ce compte n’a pas accès à l’espace de Jean-Paul.'); return; }
      qui.textContent = session.email || '';
      onglets.hidden = false; btnDeco.hidden = false;
      aller(vueCourante);
      window.dispatchEvent(new Event('fjp-connecte'));
    }).catch(function (e) {
      if (/non connecté|session expirée/.test(e.message)) { deconnexion(); return; }
      // Pas de réseau ou serveur en panne : on reste connecté et on propose de réessayer
      qui.textContent = session && session.email || '';
      app.innerHTML = '<div class="carte"><h1>Pas de connexion</h1><p>L’appli n’arrive pas à joindre le serveur. Vérifiez Internet : vous restez connecté.</p><button class="btn" type="button" id="reessayer">Réessayer</button></div>';
      document.getElementById('reessayer').onclick = demarrer;
      window.addEventListener('online', demarrer, { once: true });
    });
  }
  demarrer();
})();
