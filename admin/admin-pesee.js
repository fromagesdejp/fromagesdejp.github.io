// Les Fromages Jean-Paul — espace de Jean-Paul : rubrique « Commandes » (liste, préparation, pesée et validation)
// Après la clôture, JP rassemble les produits de chaque gourmet et coche chaque article prêt.
// Pour un fromage à la coupe, il tape le poids et le prix écrits par la fermière (sans la livraison)
// pour chaque morceau ; le prix de la fermière fait foi et le site ajoute la livraison au poids.
// Quand tous les articles sont cochés, il valide la commande : le montant devient définitif
// et le gourmet reçoit un seul mail (fromages arrivés + lieu + montant + IBAN).
(function () {
  'use strict';
  window.FJP_VUES = window.FJP_VUES || {};

  var COCHE = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';
  var STYLE = [
    '.pe-barre { height: 8px; border-radius: 999px; background: #E6ECEE; overflow: hidden; }',
    '.pe-barre span { display: block; height: 100%; border-radius: 999px; background: var(--canard); transition: width .3s; }',
    '.pe-barre.fini span { background: #1E9E57; }',
    '.pe-prog { display: flex; justify-content: space-between; align-items: baseline; gap: 8px; font-size: 13px; color: var(--texte-doux); margin: 0 0 6px; }',
    '.pe-prog b { color: var(--texte); font-size: 15px; }',
    '.pe-global { margin-top: 14px; }',
    '.pe-global + .pe-global { margin-top: 10px; }',
    '.pe-mini { display: block; width: 100%; margin-top: 6px; }',
    '.pe-mini .pe-barre { height: 5px; }',
    '.pe-ligne { display: flex; gap: 12px; align-items: flex-start; padding: 12px 0; border-top: 1px solid #EEF1F2; }',
    '.pe-ligne:first-of-type { border-top: 0; }',
    '.pe-ligne.prete .pe-nom { color: var(--texte-doux); }',
    '.pe-coche { flex-shrink: 0; width: 40px; height: 40px; border-radius: 12px; border: 2px solid #C9D5D8; background: #fff; color: transparent; display: flex; align-items: center; justify-content: center; cursor: pointer; padding: 0; transition: background .15s, border-color .15s; }',
    '.pe-coche[aria-pressed="true"] { background: #1E9E57; border-color: #1E9E57; color: #fff; }',
    '.pe-coche:disabled { cursor: default; opacity: .6; }',
    '.pe-coche:focus-visible { outline: 3px solid var(--fromage); outline-offset: 2px; }',
    '.pe-corps { flex-grow: 1; min-width: 0; }',
    '.pe-tete { display: flex; gap: 8px; align-items: baseline; }',
    '.pe-tete .pe-nom { flex-grow: 1; font-weight: 600; }',
    '.pe-tete small { display: block; font-weight: 400; color: var(--texte-doux); font-size: 13px; }',
    '.pe-modes { display: inline-flex; margin-top: 8px; border: 1.5px solid var(--bord); border-radius: 999px; overflow: hidden; }',
    '.pe-modes button { border: 0; background: #fff; color: var(--texte-doux); font: inherit; font-size: 13px; font-weight: 700; padding: 5px 14px; cursor: pointer; }',
    '.pe-modes button[aria-pressed="true"] { background: var(--canard); color: #fff; }',
    '.pe-saisie { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 8px; }',
    '.pe-saisie label { display: flex; align-items: center; gap: 4px; font-size: 13px; color: var(--texte-doux); }',
    '.pe-saisie input { width: 92px; font-size: 18px; padding: 8px 10px; border: 1.5px solid var(--bord); border-radius: 10px; font-family: inherit; text-align: right; }',
    '.pe-morceau { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 12px; width: 100%; padding: 4px 0; }',
    '.pe-morceau + .pe-morceau { border-top: 1px dashed var(--bord); }',
    '.pe-num { width: 100%; font-size: 13px; }',
    '.pe-avec { font-size: 14px; color: var(--texte); white-space: nowrap; }',
    '.pe-avec b { color: var(--canard); }',
    '.pe-saisie input:focus { outline: none; border-color: var(--canard); box-shadow: 0 0 0 3px var(--canard-clair); }',
    '.pe-total { display: flex; justify-content: space-between; align-items: baseline; margin: 12px 0; padding-top: 10px; border-top: 2px solid #EEF1F2; font-size: 17px; }',
    '.pe-total b { font-size: 22px; }',
    '.pe-manque { margin: 6px 0 0; font-size: 13px; font-weight: 700; color: #8A5A00; } .pe-manque:empty { display: none; }',
    '.pe-aide summary { cursor: pointer; font-size: 14px; font-weight: 700; color: var(--canard); padding: 6px 0; }',
    '.pe-ok { color: #1E7A46; font-weight: 700; }',
    /* La rubrique utilise .detail : on annule sa mise en ligne des blocs */
    '.detail .pe-corps, .detail .pe-barre, .detail [id^="barre-"] { display: block; padding: 0; }',
    '.detail .pe-ligne { display: flex; justify-content: flex-start; gap: 12px; padding: 12px 0; }',
    '.detail .pe-tete { display: flex; justify-content: space-between; padding: 0; }',
    '.detail .pe-modes { display: inline-flex; gap: 0; padding: 0; }',
    '.detail .pe-saisie { display: flex; justify-content: flex-start; flex-wrap: wrap; gap: 8px; padding: 0; }',
    '.detail .pe-prog, .detail .pe-total { display: flex; }'
  ].join(' ');
  if (!document.getElementById('style-pesee')) {
    var st = document.createElement('style'); st.id = 'style-pesee'; st.textContent = STYLE; document.head.appendChild(st);
  }

  var filtre = null;        // 'a_faire' | 'validees' | 'toutes' (au départ : toutes si la campagne est ouverte)
  var filtrePoint = 'tous';
  // (plus de choix Prix / Poids : JP tape les deux)           // ligne_id -> 'prix' | 'poids' (le prix par défaut)

  function nombre(v) { var n = Number(String(v).replace(/\s/g, '').replace(',', '.')); return isFinite(n) && n > 0 ? n : 0; }
  // Pesée commencée mais pas complète : gardée sur l'appareil jusqu'à ce que tous les morceaux soient remplis
  var CLE_BROUILLON = 'fjp_pesee', brouillons = {};
  try { brouillons = JSON.parse(localStorage.getItem(CLE_BROUILLON) || '{}') || {}; } catch (e) { brouillons = {}; }
  function garderBrouillons() { try { localStorage.setItem(CLE_BROUILLON, JSON.stringify(brouillons)); } catch (e) {} }
  function noterBrouillon(app, id) {
    var b = { poids: [], prix: [] };
    app.querySelectorAll('input[data-ligne="' + id + '"]').forEach(function (x) { b[x.dataset.k][Number(x.dataset.i)] = x.value; });
    brouillons[id] = b; garderBrouillons();
  }
  function oublierBrouillon(id) { if (brouillons[id]) { delete brouillons[id]; garderBrouillons(); } }
  function decimal(n) { return n == null ? '' : String(Number(n).toFixed(2)).replace('.', ','); }
  function barre(n, total) {
    var pc = total ? Math.round(100 * n / total) : 0;
    return '<div class="pe-barre' + (total && n >= total ? ' fini' : '') + '" role="progressbar" aria-label="Avancement" aria-valuemin="0" aria-valuemax="' + total + '" aria-valuenow="' + n + '"><span style="width:' + pc + '%"></span></div>';
  }

  window.FJP_VUES.pesee = function () {
    var FJP = window.FJP, esc = FJP.esc, prix = FJP.prix, app = FJP.app, nomG = FJP.nomG;
    var campagne = FJP.campagne(), points = FJP.points();
    if (!campagne) { app.innerHTML = '<div class="carte"><h1>Aucune campagne en cours</h1><p>Créez-en une dans la rubrique « Campagnes ».</p></div>'; return; }
    var ouverte = campagne.statut === 'ouverte' || campagne.statut === 'preparation';
    if (!filtre) filtre = ouverte ? 'toutes' : 'a_faire';

    var MOYENS = { virement: 'virement', especes: 'espèces', cheque: 'chèque', autre: 'autre' };
    var fermes = [], gourmets = [], tauxLivr = 0;
    return Promise.all([
      FJP.api('fermes?select=id,nom,ordre&order=ordre,id').catch(function () { return []; }),
      FJP.api('gourmets?select=id,prenom,nom,jeton&actif=eq.true&order=nom,prenom').catch(function () { return []; }),
      FJP.api('reglages?id=eq.1&select=taux_transport_kg').catch(function () { return []; })
    ]).then(function (rr) {
      fermes = rr[0]; gourmets = rr[1];
      tauxLivr = campagne.taux_transport_kg != null ? Number(campagne.taux_transport_kg) : Number((rr[2][0] || {}).taux_transport_kg || 0);
      return FJP.api('commandes?select=id,reference,montant,paye,moyen,commentaire,prete_le,point_id,gourmet_id,' +
      'gourmet:gourmets(id,prenom,nom,email,telephone,jeton),' +
      'lignes(id,quantite,prix_unitaire,poids_g,poids_reels,prix_reels,prix_final,preparee,retiree,portion:portions(libelle,mode,ordre,prix_kg,offre:offres(ordre,produit:produits(nom,ferme_id,transport))))' +
      '&campagne_id=eq.' + campagne.id + '&statut=eq.validee'); }).then(function (cmds) {
      var ouvert = null; // commande dépliée
      // Lignes rangées ferme par ferme, puis dans l'ordre de la liste
      var rangFerme = {}; fermes.forEach(function (f, i) { rangFerme[f.id] = i; });
      function fermeDe(l) { return l.portion.offre.produit.ferme_id; }
      function nomFerme(id) { var f = fermes.filter(function (x) { return x.id === id; })[0]; return f ? f.nom : ''; }
      cmds.forEach(function (c) {
        c.lignes.sort(function (a, b) {
          return ((rangFerme[fermeDe(a)] || 0) - (rangFerme[fermeDe(b)] || 0)) || (a.portion.offre.ordre - b.portion.offre.ordre) || (a.portion.ordre - b.portion.ordre);
        });
      });
      cmds.sort(function (a, b) {
        return (a.point_id - b.point_id) || String(a.gourmet.nom).localeCompare(String(b.gourmet.nom));
      });
      function articles(c) { return c.lignes.filter(function (l) { return !l.retiree; }); }
      function nbPrets(c) { return c.prete_le ? articles(c).length : articles(c).filter(function (l) { return l.preparee; }).length; }
      function chiffree(l) { return (l.poids_reels && l.poids_reels.length) || (l.prix_reels && l.prix_reels.length); }
      function ville(id) { var p = points.filter(function (x) { return x.id === id; })[0]; return p ? p.ville : ''; }

      function etat(c) {
        if (c.prete_le) return '<span class="pastille" style="background:#DFF3E7;color:#1E7A46">Validée' + (c.paye ? ' · payée' : '') + '</span>';
        var n = articles(c).length, k = nbPrets(c);
        if (k && k >= n) return '<span class="pastille">Prête à valider</span>';
        return '<span class="pastille' + (k ? '' : ' discrete') + '">' + (k ? k + '/' + n + ' prêts' : 'À préparer') + '</span>';
      }
      function texteProg(k, n) { return '<span><b>' + k + '</b> article' + (k > 1 ? 's' : '') + ' prêt' + (k > 1 ? 's' : '') + ' sur ' + n + '</span>'; }

      function enTete() {
        var validees = cmds.filter(function (c) { return c.prete_le; }).length;
        var totA = 0, totP = 0;
        cmds.forEach(function (c) { totA += articles(c).length; totP += nbPrets(c); });
        var somme = cmds.reduce(function (a, c) { return a + Number(c.montant); }, 0);
        return '<div style="display:flex;align-items:baseline;gap:8px;flex-wrap:wrap"><h1 style="font-size:20px;margin:0;flex-grow:1">Commandes</h1>' +
          '<b style="font-size:17px">' + cmds.length + ' commande' + (cmds.length > 1 ? 's' : '') + ' · ' + prix(somme) + (ouverte || validees < cmds.length ? ' (estimé)' : '') + '</b></div>' +
          '<details class="pe-aide"><summary>Comment faire ?</summary><p style="margin:4px 0 0;color:var(--texte-doux);font-size:14px">' + (ouverte
            ? 'Touchez un gourmet pour voir sa commande. Après la clôture, à l’arrivée des fromages : cochez chaque article prêt (pour la coupe, tapez le poids et le prix de la fermière de chaque morceau : le site ajoute la livraison), puis validez pour envoyer le montant exact au gourmet.'
            : 'Rassemblez les produits de chaque gourmet et cochez chaque article prêt. Pour la coupe, tapez le poids et le prix de la fermière (sans la livraison) de chaque morceau : le site ajoute la livraison. Quand tout est coché, validez : le gourmet reçoit un mail avec le lieu, l’heure et le montant exact à payer.') + '</p></details>' +
          '<div class="pe-global"><div class="pe-prog"><span><b>' + validees + '</b> commande' + (validees > 1 ? 's' : '') + ' validée' + (validees > 1 ? 's' : '') + ' sur ' + cmds.length + '</span><span>' + (cmds.length ? Math.round(100 * validees / cmds.length) : 0) + ' %</span></div>' + barre(validees, cmds.length) + '</div>' +
          '<div class="pe-global"><div class="pe-prog">' + texteProg(totP, totA) + '</div>' + barre(totP, totA) + '</div>';
      }

      function dessiner() {
        var h = '';
        if (ouverte) {
          h += '<p class="bandeau attention" style="margin:16px">Campagne ouverte : les gourmets peuvent encore modifier leur commande. La préparation et la validation se font après la clôture.</p>';
        }
        h += '<section class="carte" id="pe-entete">' + enTete() + '</section>';
        // Ajouter une commande à la place d'un gourmet (par mail, par téléphone, ou après la clôture)
        if (campagne.statut === 'ouverte' || campagne.statut === 'cloturee') {
          var sans = gourmets.filter(function (g) { return !cmds.some(function (c) { return c.gourmet_id === g.id; }); });
          h += '<section class="carte"><h2 style="margin:0 0 6px;font-size:18px">Ajouter une commande</h2>' +
            '<p style="margin:0 0 10px;font-size:14px;color:var(--texte-doux)">' + (campagne.statut === 'cloturee'
              ? 'La campagne est clôturée : les gourmets ne peuvent plus commander, mais vous pouvez encore remplir le bon à la place de l’un d’eux (ou modifier une commande : touchez-la, puis « Modifier la commande »).'
              : 'Pour un gourmet qui a commandé par mail ou par téléphone : vous remplissez son bon à sa place.') + '</p>' +
            (sans.length ? '<div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center"><select id="pe-ajout-g" style="flex:1 1 200px;width:auto">' +
              sans.map(function (g) { return '<option value="' + g.id + '">' + esc(nomG(g)) + '</option>'; }).join('') + '</select>' +
              '<button class="btn" type="button" data-ajout-cmd>Remplir son bon</button></div>'
              : '<p style="margin:0">Tous les gourmets actifs ont déjà une commande.</p>') + '</section>';
        }

        h += '<div class="filtres">' +
          [['toutes', 'Toutes'], ['a_faire', 'À préparer'], ['validees', 'Validées']].map(function (f) {
            return '<button type="button" data-filtre="' + f[0] + '" aria-pressed="' + (filtre === f[0]) + '">' + f[1] + '</button>';
          }).join('') + '</div>';
        if (points.length > 1) {
          h += '<div class="filtres" style="margin-top:0"><button type="button" data-point="tous" aria-pressed="' + (filtrePoint === 'tous') + '">Tous les points</button>' +
            points.map(function (p) { return '<button type="button" data-point="' + p.id + '" aria-pressed="' + (String(filtrePoint) === String(p.id)) + '">' + esc(p.ville) + '</button>'; }).join('') + '</div>';
        }

        var liste = cmds.filter(function (c) {
          if (filtre === 'a_faire' && c.prete_le) return false;
          if (filtre === 'validees' && !c.prete_le) return false;
          return filtrePoint === 'tous' || c.point_id === Number(filtrePoint);
        });
        h += '<div class="liste">';
        if (!liste.length) h += '<div class="ligne"><span class="txt">' + (!cmds.length ? 'Aucune commande pour l’instant.' : (filtre === 'a_faire' ? 'Tout est préparé et validé !' : 'Aucune commande.')) + '</span></div>';
        liste.forEach(function (c) {
          var n = articles(c).length, k = nbPrets(c);
          h += '<div><button type="button" class="ligne" data-ouvrir="' + c.id + '" aria-expanded="' + (ouvert === c.id) + '" style="width:100%;background:none;border:none;text-align:left;cursor:pointer;color:inherit;font:inherit;flex-wrap:wrap">' +
            '<span class="txt"><b>' + esc(nomG(c.gourmet)) + '</b><small>' + esc(ville(c.point_id)) + ' · ' + esc(c.reference || '') + '</small></span>' +
            (c.commentaire ? '<span class="pastille">un mot</span>' : '') + '<span id="etat-' + c.id + '">' + etat(c) + '</span><span class="mt" id="mt-' + c.id + '">' + prix(c.montant) + '</span>' +
            '<span class="pe-mini" id="mini-' + c.id + '">' + barre(k, n) + '</span></button>';
          if (ouvert === c.id) h += detail(c);
          h += '</div>';
        });
        h += '</div>';
        app.innerHTML = h;
      }

      // Prix d'un morceau livraison comprise : prix de la fermière + livraison au poids
      // (si l'un des deux manque : prix seul + livraison estimée, ou poids × (prix au kilo + livraison))
      function avecLivraison(l, g, e) {
        var pk = Number(l.portion.prix_kg || 0), tr = l.portion.offre.produit.transport !== false, t = tr ? tauxLivr : 0;
        if (e > 0 && g > 0) return e + t * g / 1000;
        if (e > 0) return e + (pk > 0 ? e * t / pk : 0);
        if (g > 0 && pk) return (pk + t) * g / 1000;
        return null;
      }
      function texteAvec(l, g, e) {
        var p = avecLivraison(l, g, e);
        if (p == null) return '';
        return '= <b>' + prix(Math.round(p * 100) / 100) + '</b> avec livraison' +
          (e > 0 && !(g > 0) ? ' <small>(il manque le poids)</small>' : (g > 0 && !(e > 0) ? ' <small>(il manque le prix)</small>' : ''));
      }

      // « 2 cases sur 6 remplies » : dit clairement que rien n'est encore enregistré
      function texteManque(l) {
        var b = brouillons[l.id]; if (!b) return '';
        function pleins(k) { return (b[k] || []).filter(function (v) { return nombre(v) > 0; }).length; }
        var po = pleins('poids'), pr = pleins('prix');
        if (!((po && po < l.quantite) || (pr && pr < l.quantite))) return '';
        return 'Poids : ' + po + ' sur ' + l.quantite + ' · prix : ' + pr + ' sur ' + l.quantite + '. Gardé sur cet appareil, enregistré quand tous les morceaux seront remplis.';
      }
      function saisie(l, bloque) {
        var br = !bloque && brouillons[l.id];
        if (br && (br.poids || []).length !== l.quantite) br = null; // la quantité a changé depuis
        var h = '<div class="pe-saisie">';
        var phPrix = decimal(l.portion.prix_kg != null ? l.portion.prix_kg * l.poids_g / 1000 : l.prix_unitaire);
        for (var i = 0; i < l.quantite; i++) {
          var g = l.poids_reels && l.poids_reels[i] ? l.poids_reels[i] : '';
          var e = l.prix_reels && l.prix_reels[i] != null ? decimal(l.prix_reels[i]) : '';
          if (br) { g = br.poids[i] || ''; e = (br.prix || [])[i] || ''; }
          var nomM = esc(l.portion.offre.produit.nom) + (l.quantite > 1 ? ', morceau ' + (i + 1) : '');
          h += '<div class="pe-morceau">' + (l.quantite > 1 ? '<b class="pe-num">Morceau ' + (i + 1) + '</b>' : '') +
            '<label>Poids<input type="text" inputmode="numeric" autocomplete="off" data-ligne="' + l.id + '" data-i="' + i + '" data-k="poids" value="' + esc(g) + '" placeholder="' + l.poids_g + '"' +
            (bloque ? ' disabled' : '') + ' aria-label="Poids en grammes : ' + nomM + '"> g</label>' +
            '<label>Prix fermière<input type="text" inputmode="decimal" autocomplete="off" data-ligne="' + l.id + '" data-i="' + i + '" data-k="prix" value="' + esc(e) + '" placeholder="' + phPrix + '"' +
            (bloque ? ' disabled' : '') + ' aria-label="Prix de la fermière en euros, sans la livraison : ' + nomM + '"> €</label>' +
            '<span class="pe-avec" id="avec-' + l.id + '-' + i + '" aria-live="polite">' + texteAvec(l, nombre(g), nombre(e)) + '</span></div>';
        }
        h += '</div><p class="pe-manque" id="manque-' + l.id + '" role="status">' + (bloque ? '' : texteManque(l)) + '</p><p style="margin:2px 0 6px;font-size:12px;color:var(--texte-doux)">Poids et prix écrits par la fermière (sans la livraison) : le site ajoute la livraison.</p>';
        return h;
      }

      function detail(c) {
        var bloque = !!c.prete_le;
        var n = articles(c).length, k = nbPrets(c);
        var h = '<div class="detail" id="detail-' + c.id + '">';
        h += '<div class="pe-prog" id="prog-' + c.id + '">' + texteProg(k, n) + '<span>' + (n ? Math.round(100 * k / n) : 0) + ' %</span></div>' +
          '<div id="barre-' + c.id + '" style="margin-bottom:6px">' + barre(k, n) + '</div>';
        var plusieurs = c.lignes.some(function (l) { return fermeDe(l) !== fermeDe(c.lignes[0]); });
        var fermePrec = null;
        c.lignes.forEach(function (l) {
          if (plusieurs && fermeDe(l) !== fermePrec) {
            fermePrec = fermeDe(l);
            var deLaFerme = c.lignes.filter(function (x) { return fermeDe(x) === fermePrec && !x.retiree; });
            h += '<div class="pe-ferme" style="margin:14px 0 0;padding:6px 10px;border-radius:10px;background:var(--fromage-clair,#FFF1D6);font-weight:800;font-size:14px;display:flex;justify-content:space-between;gap:8px">' +
              '<span>' + esc(nomFerme(fermePrec) || 'Autre ferme') + '</span><span style="font-weight:600;color:var(--texte-doux)">' + deLaFerme.length + ' article' + (deLaFerme.length > 1 ? 's' : '') + '</span></div>';
          }
          var nom = l.portion.offre.produit.nom + ', ' + l.portion.libelle;
          var estime = l.quantite * l.prix_unitaire;
          var coupe = l.portion.mode === 'coupe';
          if (l.retiree) {
            h += '<div class="pe-ligne" style="opacity:.5;text-decoration:line-through"><span style="width:40px"></span><div class="pe-corps"><div class="pe-tete"><span class="pe-nom">' +
              l.quantite + ' × ' + esc(nom) + '<small>retiré</small></span></div></div></div>';
            return;
          }
          var pret = bloque || l.preparee;
          h += '<div class="pe-ligne' + (pret ? ' prete' : '') + '" id="ligne-' + l.id + '">' +
            '<button type="button" class="pe-coche" data-cocher="' + l.id + '" aria-pressed="' + pret + '"' + (bloque ? ' disabled' : '') + ' aria-label="Article prêt : ' + esc(nom) + '">' + COCHE + '</button>' +
            '<div class="pe-corps"><div class="pe-tete"><span class="pe-nom">' + l.quantite + ' × ' + esc(nom) +
            '<small>' + (coupe ? 'Estimé ' + prix(estime) + (l.poids_reels && l.poids_reels.length ? ' · pesé ' + l.poids_reels.join(' + ') + ' g' : '') : 'Prix fixe') + '</small></span>' +
            '<b id="prix-' + l.id + '">' + (coupe ? (l.prix_final != null ? prix(l.prix_final) : '—') : prix(estime)) + '</b></div>' +
            (coupe ? saisie(l, bloque) : '') + '</div></div>';
        });
        h += '<div class="pe-total"><span>' + (c.prete_le ? 'Montant définitif' : 'Montant estimé') + '</span><b id="total-' + c.id + '">' + prix(c.montant) + '</b></div>';
        var g = c.gourmet || {};
        if (c.commentaire) h += '<p style="margin:0 0 8px"><b>Son mot :</b> « ' + esc(c.commentaire) + ' »</p>';
        h += '<p style="margin:0 0 10px;color:var(--texte-doux)">' + esc([g.email, g.telephone].filter(Boolean).join(' · ')) +
          (c.paye ? ' · <b style="color:#1E7A46">payée (' + esc(MOYENS[c.moyen] || '') + ')</b>' : '') + '</p>';
        if (c.prete_le) {
          h += '<p class="pe-ok" style="margin:0 0 10px">✓ Validée, mail envoyé au gourmet' + (c.paye ? ' · payée' : '') + '</p>';
          if (g.telephone && window.FJP_WA) {
            var pt = (FJP.points() || []).filter(function (x) { return x.id === c.point_id; })[0];
            h += '<div style="margin:0 0 10px">' + window.FJP_WA.bouton(g.telephone, window.FJP_WA.messages.arrivee(g, c, pt, campagne), 'Prévenir aussi par WhatsApp') + '</div>';
          }
          if (!c.paye) h += '<button class="btn clair" type="button" data-rouvrir="' + c.id + '">Corriger (annuler la validation)</button>';
        } else {
          h += '<button class="bouton" type="button" data-valider="' + c.id + '"' + (k < n ? ' disabled' : '') + '>' + texteValider(c) + '</button>' +
            '<button class="btn clair" type="button" data-modif-cmd="' + c.id + '" style="margin-top:10px">Modifier la commande (produits, quantités, lieu)</button>';
        }
        h += '</div>';
        return h;
      }
      function texteValider(c) {
        var reste = articles(c).length - nbPrets(c);
        return reste ? 'Encore ' + reste + ' article' + (reste > 1 ? 's' : '') + ' à cocher' : 'Valider et envoyer le montant à ' + esc(c.gourmet.prenom);
      }

      // Met à jour les barres, l'état et le bouton sans redessiner la page (le clavier reste ouvert)
      function majCommande(c) {
        var n = articles(c).length, k = nbPrets(c);
        var e = document.getElementById('pe-entete'); if (e) e.innerHTML = enTete();
        var et = document.getElementById('etat-' + c.id); if (et) et.innerHTML = etat(c);
        var mt = document.getElementById('mt-' + c.id); if (mt) mt.textContent = prix(c.montant);
        var mi = document.getElementById('mini-' + c.id); if (mi) mi.innerHTML = barre(k, n);
        var pg = document.getElementById('prog-' + c.id); if (pg) pg.innerHTML = texteProg(k, n) + '<span>' + (n ? Math.round(100 * k / n) : 0) + ' %</span>';
        var ba = document.getElementById('barre-' + c.id); if (ba) ba.innerHTML = barre(k, n);
        var tot = document.getElementById('total-' + c.id); if (tot) tot.textContent = prix(c.montant);
        var b = app.querySelector('[data-valider="' + c.id + '"]'); if (b) { b.disabled = k < n; b.innerHTML = texteValider(c); }
      }

      function trouverLigne(id) {
        for (var i = 0; i < cmds.length; i++) {
          for (var j = 0; j < cmds[i].lignes.length; j++) if (cmds[i].lignes[j].id === id) return { c: cmds[i], l: cmds[i].lignes[j] };
        }
        return null;
      }

      // Enregistre poids et prix d'une ligne : chaque liste est enregistrée quand tous ses morceaux
      // sont remplis (ou tous vidés)
      function enregistrer(ligneId) {
        var t = trouverLigne(ligneId); if (!t) return;
        function liste(k, entier) {
          var champs = app.querySelectorAll('input[data-ligne="' + ligneId + '"][data-k="' + k + '"]');
          var vals = Array.prototype.map.call(champs, function (x) { return nombre(x.value); });
          var pleins = vals.filter(function (v) { return v > 0; }).length;
          if (pleins && pleins < vals.length) return undefined; // on attend les autres morceaux
          if (!pleins) return null;
          return vals.map(function (v) { return entier ? Math.round(v) : Math.round(v * 100) / 100; });
        }
        var poids = liste('poids', true), prixF = liste('prix', false);
        if (poids === undefined || prixF === undefined) return;
        function pareil(a, b) { return JSON.stringify(a) === JSON.stringify(b ? b.map(Number) : null); }
        if (pareil(poids, t.l.poids_reels) && pareil(prixF, t.l.prix_reels)) { oublierBrouillon(ligneId); return; }
        var nouveau = poids && prixF;   // les deux sont remplis : l'article peut être coché
        var corps = { p_ligne_id: ligneId, p_poids: poids, p_prix: prixF };
        FJP.api('rpc/saisir_ligne', { method: 'POST', body: corps }).then(function (r) {
          if (r.erreur) {
            FJP.toast({ poids_invalides: 'Poids incorrect (en grammes, entre 1 et 20 000).', prix_invalides: 'Prix incorrect (en euros, entre 0,01 et 2 000).',
              deja_validee: 'Commande déjà validée.', poids_ou_prix: 'Poids et prix pas encore enregistrés : la mise à jour de la base (script 24) n’est pas encore faite. Prévenez Gabriel.', prix_fixe: 'Ce produit a un prix fixe.' }[r.erreur] || 'Erreur');
            return;
          }
          oublierBrouillon(ligneId);
          t.l.poids_reels = corps.p_poids; t.l.prix_reels = corps.p_prix; t.l.prix_final = r.prix_final; t.l.preparee = r.preparee;
          t.c.montant = r.montant;
          var p = document.getElementById('prix-' + ligneId); if (p) p.textContent = r.prix_final != null ? prix(r.prix_final) : '—';
          var bc = app.querySelector('[data-cocher="' + ligneId + '"]');
          if (!r.preparee) {
            if (bc) bc.setAttribute('aria-pressed', 'false');
            var li = document.getElementById('ligne-' + ligneId); if (li) li.classList.remove('prete');
          }
          majCommande(t.c);
          // Poids et prix de tous les morceaux remplis : l'article est coché tout seul
          if (nouveau && !r.preparee && bc) cocher(ligneId, bc);
        }).catch(function (e) { FJP.toast('Erreur : ' + esc(e.message)); });
      }

      function cocher(ligneId, bouton) {
        var t = trouverLigne(ligneId); if (!t) return;
        var coche = !t.l.preparee;
        if (coche && t.l.portion.mode === 'coupe' && !chiffree(t.l)) {
          FJP.toast('Indiquez d’abord le poids et le prix de chaque morceau.');
          var champ = app.querySelector('input[data-ligne="' + ligneId + '"]'); if (champ) champ.focus();
          return;
        }
        bouton.disabled = true;
        FJP.api('rpc/cocher_ligne', { method: 'POST', body: { p_ligne_id: ligneId, p_coche: coche } }).then(function (r) {
          bouton.disabled = false;
          if (r.erreur) { FJP.toast({ a_peser: 'Indiquez d’abord le prix ou le poids.', deja_validee: 'Commande déjà validée.' }[r.erreur] || 'Erreur'); return; }
          t.l.preparee = coche;
          bouton.setAttribute('aria-pressed', String(coche));
          var li = document.getElementById('ligne-' + ligneId); if (li) li.classList.toggle('prete', coche);
          majCommande(t.c);
        }).catch(function (e) { bouton.disabled = false; FJP.toast('Erreur : ' + esc(e.message)); });
      }

      // Bon du gourmet dans l'appli (son lien est créé sans mail s'il n'en a pas encore)
      function ouvrirBon(g, bouton) {
        if (!window.FJP_OUVRIR_BON || !g) return;
        bouton.disabled = true;
        (g.jeton ? Promise.resolve(g.jeton) : FJP.api('rpc/creer_lien_gourmet', { method: 'POST', body: { p_gourmet_id: g.id } }))
          .then(function (j) { g.jeton = j; window.FJP_OUVRIR_BON(j, 'Commande de ' + nomG(g), 'commandes'); })
          .catch(function (err) { bouton.disabled = false; FJP.toast('Erreur : ' + esc(err.message)); });
      }

      dessiner();

      // Prix avec livraison affiché à côté de chaque case, pendant la saisie
      app.oninput = function (e) {
        var inp = e.target.closest('input[data-ligne]'); if (!inp) return;
        var t = trouverLigne(Number(inp.dataset.ligne)); if (!t) return;
        var s2 = document.getElementById('avec-' + inp.dataset.ligne + '-' + inp.dataset.i);
        function v(k) { var x = app.querySelector('input[data-ligne="' + inp.dataset.ligne + '"][data-i="' + inp.dataset.i + '"][data-k="' + k + '"]'); return x ? nombre(x.value) : 0; }
        if (s2) s2.innerHTML = texteAvec(t.l, v('poids'), v('prix'));
        noterBrouillon(app, t.l.id);
        var mq = document.getElementById('manque-' + t.l.id); if (mq) mq.textContent = texteManque(t.l);
      };
      app.onchange = function (e) {
        var inp = e.target.closest('input[data-ligne]');
        if (inp) enregistrer(Number(inp.dataset.ligne));
      };
      // Touche « Entrée » / « Suivant » du clavier : passe au champ suivant
      app.onkeydown = function (e) {
        var inp = e.target.closest('input[data-ligne]');
        if (!inp || e.key !== 'Enter') return;
        e.preventDefault();
        var tous = Array.prototype.slice.call(app.querySelectorAll('.pe-saisie input:not([disabled])'));
        var suivant = tous[tous.indexOf(inp) + 1];
        if (suivant) suivant.focus(); else inp.blur();
      };
      app.onclick = function (e) {
        var f = e.target.closest('[data-filtre]');
        if (f) { filtre = f.dataset.filtre; ouvert = null; dessiner(); return; }
        var pt = e.target.closest('[data-point]');
        if (pt) { filtrePoint = pt.dataset.point; ouvert = null; dessiner(); return; }
        var o = e.target.closest('[data-ouvrir]');
        if (o) { var id = Number(o.dataset.ouvrir); ouvert = ouvert === id ? null : id; dessiner(); return; }
        var co = e.target.closest('[data-cocher]');
        if (co) { cocher(Number(co.dataset.cocher), co); return; }
        var v = e.target.closest('[data-valider]');
        if (v) {
          var c = cmds.filter(function (x) { return x.id === Number(v.dataset.valider); })[0];
          if (!window.confirm('Valider la commande de ' + nomG(c.gourmet) + ' (' + prix(c.montant) + ') et lui envoyer le mail avec le montant à payer ?')) return;
          v.disabled = true;
          FJP.api('rpc/valider_pesee', { method: 'POST', body: { p_commande_id: c.id } }).then(function (r) {
            if (r.erreur) {
              v.disabled = false;
              FJP.toast({ campagne_ouverte: 'La campagne est encore ouverte : attendez la clôture.', pesee_incomplete: 'Il reste des articles à cocher.', deja_validee: 'Déjà validée.' }[r.erreur] || 'Erreur');
              return;
            }
            c.prete_le = r.prete_le; c.montant = r.montant;
            // passe à la commande suivante à préparer
            var suiv = cmds.filter(function (x) { return !x.prete_le && (filtrePoint === 'tous' || x.point_id === Number(filtrePoint)); })[0];
            ouvert = suiv ? suiv.id : null;
            dessiner();
            FJP.toast(FJP.esc(nomG(c.gourmet)) + ' : validée, mail envoyé');
          }).catch(function (err) { v.disabled = false; FJP.toast('Erreur : ' + esc(err.message)); });
          return;
        }
        var mc = e.target.closest('[data-modif-cmd]');
        if (mc) {
          var cm = cmds.filter(function (x) { return x.id === Number(mc.dataset.modifCmd); })[0];
          ouvrirBon(cm.gourmet, mc); return;
        }
        if (e.target.closest('[data-ajout-cmd]')) {
          var gid = (document.getElementById('pe-ajout-g') || {}).value;
          var ga = gourmets.filter(function (x) { return x.id === gid; })[0];
          if (ga) ouvrirBon(ga, e.target.closest('[data-ajout-cmd]'));
          return;
        }
        var ro = e.target.closest('[data-rouvrir]');
        if (ro) {
          var cr = cmds.filter(function (x) { return x.id === Number(ro.dataset.rouvrir); })[0];
          if (!window.confirm('Annuler la validation de la commande de ' + nomG(cr.gourmet) + ' pour corriger ? Un nouveau mail partira quand vous la validerez à nouveau.')) return;
          FJP.api('rpc/rouvrir_pesee', { method: 'POST', body: { p_commande_id: cr.id } }).then(function (r) {
            if (r.erreur) { FJP.toast('Commande déjà payée : impossible de la corriger.'); return; }
            cr.prete_le = null; filtre = 'a_faire'; dessiner();
          }).catch(function (err) { FJP.toast('Erreur : ' + esc(err.message)); });
        }
      };
    });
  };
})();
