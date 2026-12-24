// Les Fromages Jean-Paul — espace de Jean-Paul : campagnes
(function () {
  'use strict';
  window.FJP_VUES = window.FJP_VUES || {};

  var STATUTS = { preparation: 'En préparation', ouverte: 'Ouverte', cloturee: 'Clôturée', terminee: 'Terminée' };
  var choisie = null;   // id de la campagne affichée
  var nouvelleOuverte = false;

  // ---- Dates à l'heure de Paris ----
  function partsParis(d) {
    var o = {};
    new Intl.DateTimeFormat('fr-FR', { timeZone: 'Europe/Paris', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
      .formatToParts(d).forEach(function (p) { o[p.type] = p.value; });
    return o;
  }
  function versChamp(iso) {          // ISO -> valeur d'un champ date et heure (heure de Paris)
    if (!iso) return '';
    var p = partsParis(new Date(iso));
    return p.year + '-' + p.month + '-' + p.day + 'T' + p.hour + ':' + p.minute;
  }
  function depuisChamp(v) {          // valeur d'un champ (heure de Paris) -> ISO
    if (!v) return null;
    var m = v.match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/);
    if (!m) return null;
    var voulu = Date.UTC(+m[1], m[2] - 1, +m[3], +m[4], +m[5]);
    var t = voulu;
    for (var i = 0; i < 2; i++) {
      var p = partsParis(new Date(t));
      var vu = Date.UTC(+p.year, p.month - 1, +p.day, +p.hour, +p.minute);
      t += voulu - vu;
    }
    return new Date(t).toISOString();
  }
  // Rappels proposés, en heures avant la fin de commande
  var RAPPELS = [168, 120, 72, 48, 24, 12, 3];
  function libRappel(h) {
    if (h % 168 === 0) return h === 168 ? '1 semaine' : (h / 168) + ' semaines';
    if (h % 24 === 0) return h === 24 ? '24 h' : (h / 24) + ' jours';
    return h + ' h';
  }
  function val(id) { var e = document.getElementById(id); return e ? e.value.trim() : ''; }

  function vueCampagnes() {
    var F = window.FJP, api = F.api, esc = F.esc, toast = F.toast, app = F.app;

    return Promise.all([
      api('campagnes?select=*,points_livraison(*),commandes(count),offres(id,retire,portions(id))&order=cloture.desc'),
      api('gourmets?select=id,prenom,nom&actif=eq.true&order=nom,prenom'),
      api('fermes?select=*&order=ordre,id'),
      api('reglages?id=eq.1&select=taux_transport_kg')
    ]).then(function (rr) {
      var camps = rr[0], gourmets = rr[1], fermes = rr[2];
      var tauxReglages = Number((rr[3][0] || {}).taux_transport_kg || 0);
      function euros(n) { return Number(n).toFixed(2).replace('.', ',') + ' €'; }
      function tauxDe(cx) { return cx && cx.taux_transport_kg != null ? Number(cx.taux_transport_kg) : tauxReglages; }
      function nomFerme(id) { var f = fermes.filter(function (x) { return x.id === id; })[0]; return f ? f.nom : ''; }
      var plusieursFermes = fermes.filter(function (f) { return f.actif; }).length > 1 || camps.some(function (c) { return c.ferme_id !== (camps[0] || {}).ferme_id; });
      var nvFerme = null; // ferme choisie pour la nouvelle campagne
      // Gourmets qui recevront le mail d'ouverture (invités de la campagne)
      function invites(exclus) {
        exclus = exclus || [];
        return gourmets.filter(function (g) { return exclus.indexOf(g.id) < 0; });
      }
      function listeNoms(l) {
        var noms = l.slice(0, 8).map(function (g) { return g.prenom + ' ' + String(g.nom || '').toUpperCase(); });
        return noms.join(', ') + (l.length > 8 ? ' et ' + (l.length - 8) + ' autres' : '');
      }
      function phraseMail(l) {
        return l.length === gourmets.length ? 'à TOUS les gourmets (' + l.length + ')' : 'à ' + l.length + ' gourmet' + (l.length > 1 ? 's' : '') + ' : ' + listeNoms(l);
      }
      // Ouverture tout de suite ou dans les 10 minutes (les ouvertures automatiques passent toutes les 5 minutes)
      function bientot(iso) { return iso && new Date(iso).getTime() <= Date.now() + 10 * 60000; }
      var choixOuvert = false;
      camps.forEach(function (c) { c.nb_offres = (c.offres || []).filter(function (o) { return !o.retire && o.portions && o.portions.length; }).length; });
      camps.forEach(function (c) { c.points_livraison.sort(function (a, b) { return (a.ordre - b.ordre) || (a.id - b.id); }); });
      var courante = F.campagne();
      if (!choisie || !camps.some(function (c) { return c.id === choisie; })) choisie = courante ? courante.id : (camps[0] && camps[0].id);

      function dessiner() {
        var c = camps.filter(function (x) { return x.id === choisie; })[0];
        var h = '<div class="filtres" style="margin-top:16px">';
        camps.forEach(function (x) {
          h += '<button type="button" data-choisir="' + x.id + '" aria-pressed="' + (x.id === choisie) + '">' + (plusieursFermes ? esc(nomFerme(x.ferme_id)) + ' — ' : '') + esc(x.nom) + ' · ' + esc(STATUTS[x.statut]) + '</button>';
        });
        h += '<button type="button" data-nouvelle>' + (nouvelleOuverte ? 'Fermer' : '+ Préparer une nouvelle campagne') + '</button></div>';

        if (nouvelleOuverte) {
          var cSel = camps.filter(function (x) { return x.id === choisie; })[0];
          if (!nvFerme) nvFerme = cSel ? cSel.ferme_id : (fermes[0] || {}).id;
          var sources = camps.filter(function (x) { return x.ferme_id === nvFerme; });
          var autres = camps.filter(function (x) { return x.ferme_id !== nvFerme; });
          h += '<section class="carte"><h1 style="font-size:20px">Nouvelle campagne</h1>' +
            '<p style="font-size:14px;color:var(--texte-doux)">Chaque ferme a ses propres campagnes (dates, livraison, produits). La nouvelle campagne reprend les points de livraison et le message de la campagne copiée, et ses produits et prix si elle est de la même ferme. Elle reste invisible pour les gourmets jusqu’à son ouverture.</p>' +
            '<div class="champ"><label for="nv-ferme">Ferme</label><select id="nv-ferme">' +
            fermes.filter(function (f) { return f.actif; }).map(function (f) { return '<option value="' + f.id + '"' + (f.id === nvFerme ? ' selected' : '') + '>' + esc(f.nom) + '</option>'; }).join('') + '</select></div>' +
            '<div class="champ"><label for="nv-source">Copier la campagne</label><select id="nv-source">' +
            sources.map(function (x, i) { return '<option value="' + x.id + '"' + (i === 0 ? ' selected' : '') + '>' + esc(x.nom) + ' (produits et prix repris)</option>'; }).join('') +
            autres.map(function (x) { return '<option value="' + x.id + '">' + esc(nomFerme(x.ferme_id)) + ' — ' + esc(x.nom) + ' (points et message seulement)</option>'; }).join('') +
            '<option value=""' + (sources.length ? '' : ' selected') + '>Aucune : partir de zéro</option></select></div>' +
            '<div class="champ"><label for="nv-nom">Nom</label><input id="nv-nom" placeholder="Ex. : Commande de printemps 2027"></div>' +
            '<div class="grille2"><div class="champ"><label for="nv-ouv">Ouverture automatique</label><input id="nv-ouv" type="datetime-local"><small style="display:block;font-size:12px;color:var(--texte-doux);margin-top:4px">Laissez vide pour ouvrir vous-même : aucun mail ne part avant.</small></div>' +
            '<div class="champ"><label for="nv-clo">Fin de commande</label><input id="nv-clo" type="datetime-local"></div></div>' +
            '<div class="champ"><label for="nv-livr">Livraison</label><input id="nv-livr" type="date"></div>' +
            '<div class="champ"><label for="nv-taux">Frais de livraison (€ par kg)</label><input id="nv-taux" type="text" inputmode="decimal" value="' +
              esc(String(tauxDe(sources[0])).replace('.', ',')) + '"><small style="display:block;font-size:12px;color:var(--texte-doux);margin-top:4px">Propre à cette campagne (repris de la dernière campagne de cette ferme). Modifiable ensuite tant que la campagne n’est pas terminée.</small></div>' +
            '<button class="bouton" type="button" data-creer-camp>Préparer cette campagne</button></section>';
        }

        if (!c) { app.innerHTML = h + '<div class="carte"><p>Aucune campagne.</p></div>'; return; }
        var nb = (c.commandes && c.commandes[0] && c.commandes[0].count) || 0;
        // Ouverture programmée : rappel de qui recevra le mail
        if (c.statut === 'preparation') {
          var lI = invites(c.exclus);
          h += '<div class="bandeau ' + (c.ouverture && bientot(c.ouverture) ? 'attention' : 'info') + '" style="margin:12px 16px 0">📧 ' + (c.ouverture
            ? 'Ouverture automatique le <b>' + esc(new Date(c.ouverture).toLocaleString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' })) + '</b> : le mail d’ouverture partira alors ' + esc(phraseMail(lI)) + '.'
            : 'Pas de date d’ouverture : aucun mail ne part tant que vous ne touchez pas « Ouvrir maintenant ». Il partira alors ' + esc(phraseMail(lI)) + '.') + '</div>';
        }
        // Ce qui manque pour que les gourmets puissent commander
        var manque = [];
        if (!c.points_livraison.length) manque.push('aucun point de livraison (ajoutez-en un plus bas)');
        if (c.nb_offres === 0) manque.push('aucun produit proposé (rubrique « Produits », bouton « Proposer », puis une portion avec son prix)');
        if (manque.length && c.statut !== 'terminee') h += '<div class="bandeau attention" style="margin:12px 16px 0"><b>Les gourmets ne peuvent pas encore commander :</b> ' + esc(manque.join(' ; ')) + '.</div>';
        h += '<section class="carte"><div style="display:flex;gap:8px;align-items:center"><h1 style="flex-grow:1;font-size:22px">' + esc(c.nom) + '</h1>' +
          '<span class="pastille discrete">' + esc(STATUTS[c.statut]) + '</span></div>' +
          (plusieursFermes ? '<p style="margin:0;font-weight:800;color:var(--canard)">' + esc(nomFerme(c.ferme_id)) + '</p>' : '') +
          '<p style="margin:0 0 12px;font-size:14px;color:var(--texte-doux)">' + nb + ' commande(s) enregistrée(s)</p>' +
          '<div class="champ"><label for="c-nom">Nom</label><input id="c-nom" value="' + esc(c.nom) + '"></div>' +
          '<div class="champ"><label for="c-msg">Message d’accueil (affiché en haut du bon de commande)</label><textarea id="c-msg" rows="4">' + esc(c.message || '') + '</textarea></div>' +
          '<div class="grille2"><div class="champ"><label for="c-ouv">Ouverture automatique</label><input id="c-ouv" type="datetime-local" value="' + versChamp(c.ouverture) + '"></div>' +
          '<div class="champ"><label for="c-clo">Fin de commande</label><input id="c-clo" type="datetime-local" value="' + versChamp(c.cloture) + '"></div></div>' +
          '<div class="grille2"><div class="champ"><label for="c-livr">Livraison</label><input id="c-livr" type="date" value="' + esc(c.livraison || '') + '"></div>' +
          '<div class="champ"><label for="c-proch">Prochaine commande (facultatif)</label><input id="c-proch" type="date" value="' + esc(c.prochaine_commande || '') + '"></div></div>' +
          '<button class="bouton" type="button" data-enr-camp="' + c.id + '">Enregistrer</button>' +
          '<p style="font-size:13px;color:var(--texte-doux);margin:8px 0 0">Heures de Paris. La campagne s’ouvre et se ferme toute seule à ces heures.</p></section>';

        // Frais de livraison (€ par kg), modifiables tant que la campagne n'est pas terminée
        var tauxPropre = c.taux_transport_kg != null ? Number(c.taux_transport_kg) : null;
        var tauxApplique = tauxPropre != null ? tauxPropre : tauxReglages;
        h += '<section class="carte"><h2 style="font-size:18px;margin:0 0 6px">Frais de livraison</h2>' +
          '<p style="margin:0 0 10px;font-size:16px">Appliqués à cette campagne : <b>' + euros(tauxApplique) + ' par kg</b>' +
          (tauxPropre != null ? ' <small style="color:var(--texte-doux)">(tarif propre à la campagne)</small>' : ' <small style="color:var(--texte-doux)">(tarif des Réglages)</small>') + '</p>';
        if (c.statut === 'terminee') {
          h += '<p style="margin:0;font-size:13px;color:var(--texte-doux)">Campagne terminée : ce tarif ne change plus.</p></section>';
        } else {
          h += '<div class="champ"><label for="c-taux">Tarif de cette campagne (€ par kg)</label>' +
            '<input id="c-taux" type="text" inputmode="decimal" value="' + (tauxPropre != null ? esc(String(tauxPropre).replace('.', ',')) : '') + '" placeholder="' + esc(String(tauxReglages).replace('.', ',')) + '">' +
            '<small>Vide = tarif des Réglages (' + euros(tauxReglages) + ' par kg).</small></div>' +
            '<button class="bouton" type="button" data-enr-taux="' + c.id + '">Enregistrer et recalculer les prix</button>' +
            '<p style="font-size:13px;color:var(--texte-doux);margin:8px 0 0">Tous les prix de la campagne sont recalculés, même les commandes déjà validées et les morceaux déjà pesés ou chiffrés. Seules les commandes payées restent telles quelles.</p></section>';
        }

        // Rappels par mail avant la fin de commande (réglables pour chaque campagne)
        if (Array.isArray(c.rappels)) {
          var rap = c.rappels.slice().sort(function (a, b) { return b - a; });
          var choix = RAPPELS.slice();
          rap.forEach(function (x) { if (choix.indexOf(x) < 0) choix.push(x); });
          choix.sort(function (a, b) { return b - a; });
          h += '<section class="carte"><h2 style="margin:0 0 6px;font-size:18px">Rappels par mail</h2>' +
            '<p style="margin:0 0 4px;font-size:14px;color:var(--texte-doux)">Avant la fin de commande, aux gourmets invités qui n’ont pas encore commandé. Touchez pour choisir (plusieurs possibles) :</p>' +
            '<div class="filtres" style="margin:8px 0 4px">' + choix.map(function (x) {
              return '<button type="button" data-rappel="' + x + '" aria-pressed="' + (rap.indexOf(x) >= 0) + '">' + esc(libRappel(x)) + ' avant</button>';
            }).join('') + '</div>' +
            '<div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin:6px 0 0;font-size:14px">Autre :' +
              '<input id="r-nb" aria-label="Combien de temps avant" inputmode="numeric" style="width:64px" placeholder="10">' +
              '<select id="r-unite" aria-label="Jours ou heures" style="width:auto"><option value="24">jours</option><option value="1">heures</option></select> avant' +
              '<button class="btn clair" type="button" data-rappel-ajout>Ajouter</button></div>' +
            '<p style="margin:10px 0 0;font-size:14px">' + (!rap.length ? 'Aucun rappel : seul le mail d’ouverture part.'
              : 'Prévus : ' + rap.map(function (x) {
                  var m = new Date(new Date(c.cloture).getTime() - x * 3600000);
                  return '<b>' + esc(m.toLocaleString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Paris' })) + '</b>' + (m.getTime() < Date.now() ? ' (passé)' : '');
                }).join(', ') + '.') + '</p></section>';
        }

        // Points de livraison
        h += '<section class="carte"><h2 style="margin:0 0 10px;font-size:18px">Points de livraison</h2>';
        c.points_livraison.forEach(function (p) {
          var x = 'pt' + p.id + '-';
          h += '<div class="carte" style="margin:8px 0;padding:12px;box-shadow:none;border:1px solid #E2E8EA">' +
            '<div class="grille2"><div class="champ"><label for="' + x + 'ville">Ville</label><input id="' + x + 'ville" value="' + esc(p.ville) + '"></div>' +
            '<div class="champ"><label for="' + x + 'heure">Heure</label><input id="' + x + 'heure" value="' + esc(p.heure || '') + '" placeholder="Ex. : 18 h"></div></div>' +
            '<div class="champ"><label for="' + x + 'lieu">Lieu</label><input id="' + x + 'lieu" value="' + esc(p.lieu || '') + '"></div>' +
            '<div class="champ"><label for="' + x + 'date">Date, si différente de la livraison</label><input id="' + x + 'date" type="date" value="' + esc(p.date_livraison || '') + '"></div>' +
            '<div style="display:flex;gap:8px"><button class="btn" type="button" data-enr-pt="' + p.id + '">Enregistrer</button>' +
            '<button class="btn rouge" type="button" data-sup-pt="' + p.id + '">Supprimer</button></div></div>';
        });
        h += '<button class="btn clair" type="button" data-ajout-pt="' + c.id + '">+ Ajouter un point de livraison</button>';
        // Reprendre les points d'une autre campagne (ex. Joué-lès-Tours et domicile de JP)
        var autresPts = camps.filter(function (x) { return x.id !== c.id && x.points_livraison.length; });
        if (autresPts.length) {
          h += '<div style="margin-top:14px;padding-top:12px;border-top:1px solid #EEF1F2"><div class="champ"><label for="cp-source">Reprendre les points de livraison d’une autre campagne</label><select id="cp-source">' +
            autresPts.map(function (x) {
              return '<option value="' + x.id + '">' + (plusieursFermes ? esc(nomFerme(x.ferme_id)) + ' — ' : '') + esc(x.nom) + ' : ' + esc(x.points_livraison.map(function (pt) { return pt.ville; }).join(', ')) + '</option>';
            }).join('') + '</select></div>' +
            '<button class="btn" type="button" data-copier-pts="' + c.id + '">Reprendre ces points</button></div>';
        }
        h += '</section>';

        // Destinataires des mails (ouverture et rappels)
        var exclus = c.exclus || [];
        var nbInvites = gourmets.filter(function (g) { return exclus.indexOf(g.id) < 0; }).length;
        var tous = nbInvites === gourmets.length;
        // Annonce pour un groupe WhatsApp (gratuit : WhatsApp s'ouvre avec le message, on choisit le groupe)
        if (window.FJP_WA && c.statut !== 'terminee') {
          var annonce = window.FJP_WA.messages.ouverture(c, plusieursFermes ? nomFerme(c.ferme_id) : '');
          h += '<section class="carte"><h2 style="margin:0 0 6px;font-size:18px">Annonce WhatsApp</h2>' +
            '<p style="margin:0 0 10px;font-size:14px;color:var(--texte-doux)">Pour prévenir un groupe WhatsApp de gourmets. WhatsApp s’ouvre avec le message prêt : choisissez le groupe, puis « Envoyer ». (Chaque gourmet garde son lien personnel, reçu par mail.)</p>' +
            '<div style="display:flex;gap:8px;flex-wrap:wrap">' + window.FJP_WA.bouton(null, annonce, 'Partager sur WhatsApp') +
            '<button class="btn clair" type="button" data-copier-annonce="' + c.id + '">Copier le message</button></div></section>';
        }
        h += '<section class="carte"><h2 style="margin:0 0 6px;font-size:18px">Gourmets invités</h2>' +
          '<p style="margin:0 0 10px;font-size:14px;color:var(--texte-doux)">Ils reçoivent le mail d’ouverture et les rappels, et voient cette campagne sur leur bon (les autres ne la voient pas) : <b style="color:var(--texte)">' + nbInvites + ' gourmet' + (nbInvites > 1 ? 's' : '') + ' sur ' + gourmets.length + '</b>.</p>' +
          '<label style="display:flex;gap:10px;align-items:center;font-weight:700;font-size:16px;padding:8px 0;cursor:pointer"><input type="checkbox" id="dest-tous" style="width:22px;height:22px;flex:none;margin:0"' + (tous ? ' checked' : '') + '> Inviter tout le monde</label>' +
          '<details id="dest-choix"' + (choixOuvert || !tous ? ' open' : '') + '><summary style="cursor:pointer;color:var(--canard);font-weight:700;padding:6px 0">Choisir les gourmets (décocher ceux qui ne sont pas invités)</summary>' +
          '<div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(200px,1fr));gap:2px 12px;margin-top:6px">' +
          gourmets.map(function (g) {
            return '<label style="display:flex;gap:8px;align-items:center;padding:6px 0;cursor:pointer"><input type="checkbox" data-dest="' + g.id + '" style="width:20px;height:20px;flex:none;margin:0"' + (exclus.indexOf(g.id) < 0 ? ' checked' : '') + '> ' + esc(g.prenom + ' ' + String(g.nom || '').toUpperCase()) + '</label>';
          }).join('') + '</div></details></section>';

        // Statut
        h += '<section class="carte"><h2 style="margin:0 0 10px;font-size:18px">Statut</h2><div class="actions" style="margin:0">';
        if (c.statut === 'preparation') h += '<button class="bouton" type="button" data-statut="ouverte">Ouvrir maintenant</button>';
        if (c.statut === 'ouverte') h += '<button class="bouton second" type="button" data-statut="cloturee">Clôturer maintenant</button>';
        if (c.statut === 'cloturee') h += '<button class="bouton second" type="button" data-statut="ouverte">Rouvrir (penser à repousser la fin de commande)</button>' +
          '<button class="bouton" type="button" data-statut="terminee">Terminer (tout est livré et payé)</button>' +
          '<small style="display:block;text-align:center;color:var(--texte-doux);font-size:13px">Se fait tout seul 7 jours après que toutes les commandes sont pesées et payées.</small>';
        if (c.statut === 'terminee') h += '<p style="margin:0">Campagne archivée.</p>';
        h += '</div></section>';
        app.innerHTML = h;
      }

      function recharger(msg) {
        return F.recharger ? F.recharger(msg) : Promise.resolve();
      }
      function echec(e) {
        var m = e.message || '';
        if (/une_campagne_ouverte_par_ferme|une_seule_campagne_ouverte|duplicate/i.test(m)) m = 'Une autre campagne de cette ferme est déjà ouverte : clôturez-la d’abord.';
        else if (/foreign key/i.test(m)) m = 'Impossible : des commandes utilisent ce point de livraison.';
        else if (/check/i.test(m)) m = 'Vérifiez les dates : l’ouverture doit être avant la fin de commande.';
        toast('Erreur : ' + esc(m));
      }

      dessiner();
      // Cocher / décocher les destinataires : enregistré tout de suite
      app.onchange = function (e) {
        if (e.target.id === 'nv-ferme') {
          var garde = { nom: val('nv-nom'), ouv: val('nv-ouv'), clo: val('nv-clo'), livr: val('nv-livr') };
          nvFerme = Number(e.target.value); dessiner();
          document.getElementById('nv-nom').value = garde.nom; document.getElementById('nv-ouv').value = garde.ouv;
          document.getElementById('nv-clo').value = garde.clo; document.getElementById('nv-livr').value = garde.livr;
          return;
        }
        var c3 = camps.filter(function (y) { return y.id === choisie; })[0];
        if (!c3) return;
        var nouv = null;
        if (e.target.id === 'dest-tous') {
          nouv = e.target.checked ? [] : gourmets.map(function (g) { return g.id; });
          choixOuvert = !e.target.checked;
        } else if (e.target.dataset && e.target.dataset.dest) {
          nouv = Array.prototype.filter.call(app.querySelectorAll('[data-dest]'), function (x) { return !x.checked; }).map(function (x) { return x.dataset.dest; });
          choixOuvert = true;
        }
        if (!nouv) return;
        api('campagnes?id=eq.' + c3.id, { method: 'PATCH', body: { exclus: nouv } }).then(function () {
          c3.exclus = nouv; var y = window.scrollY; dessiner(); window.scrollTo(0, y); toast('Destinataires enregistrés');
        }).catch(echec);
      };
      app.onclick = function (e) {
        var b = e.target.closest('button'); if (!b) return;
        var d = b.dataset;
        if (d.choisir) { choisie = Number(d.choisir); nouvelleOuverte = false; dessiner(); return; }
        if (d.nouvelle !== undefined) { nouvelleOuverte = !nouvelleOuverte; dessiner(); return; }
        if (d.creerCamp !== undefined) {
          var nom = val('nv-nom'), clo = depuisChamp(val('nv-clo'));
          if (!nom || !clo) { toast('Indiquez au moins le nom et la fin de commande.'); return; }
          var tauxNv = Number(String(val('nv-taux')).replace(',', '.'));
          if (val('nv-taux') === '' || !isFinite(tauxNv) || tauxNv < 0 || tauxNv > 20) { toast('Frais de livraison incorrects (en euros par kg, ex. 1,20).'); return; }
          var ouv = depuisChamp(val('nv-ouv'));
          var src = camps.filter(function (y) { return y.id === Number(val('nv-source')); })[0];
          var lInv = invites(src ? src.exclus : []);
          var msgCreer;
          if (!ouv) msgCreer = 'Créer « ' + nom + ' » ?\n\nSans date d’ouverture, elle reste en préparation : AUCUN mail ne part tant que vous ne touchez pas « Ouvrir maintenant ».';
          else if (bientot(ouv)) msgCreer = '⚠️ ATTENTION : « ' + nom + ' » va s’ouvrir TOUT DE SUITE (dans moins de 5 minutes).\n\nLe mail d’ouverture partira ' + phraseMail(lInv) + '.\n\nPour choisir d’abord les gourmets invités, touchez « Annuler » et videz la date d’ouverture.\n\nCréer et ouvrir maintenant ?';
          else msgCreer = 'Créer « ' + nom + ' » ?\n\nElle s’ouvrira toute seule le ' + new Date(ouv).toLocaleString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' }) + ', et le mail d’ouverture partira alors ' + phraseMail(lInv) + '.\n\nVous pourrez changer les invités d’ici là.';
          if (!window.confirm(msgCreer)) return;
          b.disabled = true;
          api('rpc/dupliquer_campagne', { method: 'POST', body: {
            p_source: val('nv-source') ? Number(val('nv-source')) : null, p_ferme_id: Number(val('nv-ferme')) || null, p_nom: nom, p_ouverture: depuisChamp(val('nv-ouv')), p_cloture: clo, p_livraison: val('nv-livr') || null
          } }).then(function (id) {
            return api('campagnes?id=eq.' + id, { method: 'PATCH', body: { taux_transport_kg: tauxNv } }).then(function () { return id; });
          }).then(function (id) { choisie = id; nouvelleOuverte = false; nvFerme = null; try { localStorage.setItem('fjp_campagne', String(id)); } catch (e2) {} return recharger('Campagne préparée : vérifiez les produits et les prix dans « Produits ».'); })
            .catch(function (er) { b.disabled = false; echec(er); });
          return;
        }
        if (d.rappel || d.rappelAjout !== undefined) {
          var cR = camps.filter(function (y) { return y.id === choisie; })[0];
          if (!cR) return;
          var liste = (cR.rappels || []).slice();
          if (d.rappel) {
            var hr = Number(d.rappel), i = liste.indexOf(hr);
            if (i >= 0) liste.splice(i, 1); else liste.push(hr);
          } else {
            var nbR = Number(String(val('r-nb')).replace(',', '.')), hA = Math.round(nbR * Number(val('r-unite')));
            if (!(hA >= 1 && hA <= 720)) { toast('Indiquez un nombre de jours (30 au plus) ou d’heures.'); return; }
            if (liste.indexOf(hA) >= 0) { toast('Ce rappel est déjà prévu.'); return; }
            if (liste.length >= 10) { toast('10 rappels au plus.'); return; }
            liste.push(hA);
          }
          liste.sort(function (a, b) { return b - a; });
          b.disabled = true;
          api('campagnes?id=eq.' + cR.id, { method: 'PATCH', body: { rappels: liste } }).then(function () {
            cR.rappels = liste;
            var garde = {}, ids = ['c-nom', 'c-msg', 'c-ouv', 'c-clo', 'c-livr', 'c-proch'];
            ids.forEach(function (k) { var el = document.getElementById(k); if (el) garde[k] = el.value; });
            var y = window.scrollY; dessiner(); window.scrollTo(0, y);
            ids.forEach(function (k) { var el = document.getElementById(k); if (el && k in garde) el.value = garde[k]; });
            toast(liste.length ? 'Rappels enregistrés' : 'Plus aucun rappel pour cette campagne');
          }).catch(function (er) { b.disabled = false; echec(er); });
          return;
        }
        if (d.enrTaux) {
          var cT = camps.filter(function (y) { return y.id === Number(d.enrTaux); })[0];
          var brut = val('c-taux').replace(',', '.');
          var nouveau = brut === '' ? null : Number(brut);
          if (nouveau != null && (!isFinite(nouveau) || nouveau < 0 || nouveau > 20)) { toast('Tarif incorrect (en euros par kg, ex. 1,20).'); return; }
          var avant = cT.taux_transport_kg != null ? Number(cT.taux_transport_kg) : null;
          if (nouveau === avant) { toast('Tarif inchangé.'); return; }
          var bT = e.target.closest('[data-enr-taux]'); bT.disabled = true;
          api('commandes?select=id,prete_le,paye&statut=eq.validee&campagne_id=eq.' + cT.id).then(function (cmds) {
            var validees = cmds.filter(function (x) { return x.prete_le && !x.paye; }).length;
            var applique = nouveau != null ? nouveau : tauxReglages;
            if (!window.confirm('Frais de livraison de « ' + cT.nom + ' » : ' + euros(applique) + ' par kg.\n\nLes prix de toutes les commandes non payées vont être recalculés' +
                (validees ? ', dont ' + validees + ' commande' + (validees > 1 ? 's' : '') + ' déjà validée' + (validees > 1 ? 's' : '') + ' (aucun mail ne part : renvoyez le nouveau montant avec « Relancer » dans Paiements)' : '') + '.\n\nContinuer ?')) { bT.disabled = false; return; }
            return api('campagnes?id=eq.' + cT.id, { method: 'PATCH', body: { taux_transport_kg: nouveau } }).then(function () {
              return recharger('Frais de livraison enregistrés : ' + euros(applique) + ' par kg, prix recalculés' +
                (validees ? (validees > 1 ? '. Pensez à « Relancer » les ' + validees + ' commandes déjà validées' : '. Pensez à « Relancer » la commande déjà validée') : ''));
            });
          }).catch(function (er) { bT.disabled = false; echec(er); });
          return;
        }
        if (d.enrCamp) {
          var corps = { nom: val('c-nom'), message: val('c-msg') || null, ouverture: depuisChamp(val('c-ouv')), cloture: depuisChamp(val('c-clo')),
            livraison: val('c-livr') || null, prochaine_commande: val('c-proch') || null };
          if (!corps.nom || !corps.cloture) { toast('Le nom et la fin de commande sont obligatoires.'); return; }
          var cE = camps.filter(function (y) { return y.id === Number(d.enrCamp); })[0];
          if (cE && cE.statut === 'preparation' && bientot(corps.ouverture) && new Date(corps.cloture) > new Date() &&
              !window.confirm('⚠️ Avec cette date d’ouverture, « ' + corps.nom + ' » va s’ouvrir dans moins de 5 minutes.\n\nLe mail d’ouverture partira ' + phraseMail(invites(cE.exclus)) + '.\n\nEnregistrer quand même ?')) return;
          api('campagnes?id=eq.' + d.enrCamp, { method: 'PATCH', body: corps }).then(function () { return recharger('Campagne enregistrée'); }).catch(echec);
          return;
        }
        if (d.enrPt) {
          var x = 'pt' + d.enrPt + '-';
          api('points_livraison?id=eq.' + d.enrPt, { method: 'PATCH', body: { ville: val(x + 'ville'), lieu: val(x + 'lieu') || null, heure: val(x + 'heure') || null, date_livraison: val(x + 'date') || null } })
            .then(function () { return recharger('Point de livraison enregistré'); }).catch(echec);
          return;
        }
        if (d.supPt) {
          if (!window.confirm('Supprimer ce point de livraison ?')) return;
          api('points_livraison?id=eq.' + d.supPt, { method: 'DELETE' }).then(function () { return recharger('Point supprimé'); }).catch(echec);
          return;
        }
        if (d.copierAnnonce) {
          var ca = camps.filter(function (y) { return y.id === Number(d.copierAnnonce); })[0];
          var txt = window.FJP_WA.messages.ouverture(ca, plusieursFermes ? nomFerme(ca.ferme_id) : '');
          if (navigator.clipboard) navigator.clipboard.writeText(txt).then(function () { toast('Message copié : collez-le dans WhatsApp'); }, function () { window.prompt('Copiez ce message :', txt); });
          else window.prompt('Copiez ce message :', txt);
          return;
        }
        if (d.copierPts) {
          var cc = camps.filter(function (y) { return y.id === Number(d.copierPts); })[0];
          var src = camps.filter(function (y) { return y.id === Number(val('cp-source')); })[0];
          if (!src) return;
          var deja = {}; cc.points_livraison.forEach(function (pt) { deja[(pt.ville + '|' + (pt.lieu || '')).toLowerCase()] = true; });
          var nouveaux = src.points_livraison.filter(function (pt) { return !deja[(pt.ville + '|' + (pt.lieu || '')).toLowerCase()]; })
            .map(function (pt, i) { return { campagne_id: cc.id, ville: pt.ville, lieu: pt.lieu, heure: pt.heure, ordre: cc.points_livraison.length + i + 1 }; });
          if (!nouveaux.length) { toast('Ces points de livraison sont déjà dans la campagne.'); return; }
          b.disabled = true;
          api('points_livraison', { method: 'POST', body: nouveaux })
            .then(function () { return recharger(nouveaux.length + ' point' + (nouveaux.length > 1 ? 's' : '') + ' de livraison repris : vérifiez les heures.'); })
            .catch(function (er) { b.disabled = false; echec(er); });
          return;
        }
        if (d.ajoutPt) {
          var c = camps.filter(function (y) { return y.id === Number(d.ajoutPt); })[0];
          api('points_livraison', { method: 'POST', body: { campagne_id: c.id, ville: 'Nouvelle ville', ordre: c.points_livraison.length + 1 } })
            .then(function () { return recharger('Point ajouté : indiquez la ville, le lieu et l’heure.'); }).catch(echec);
          return;
        }
        if (d.statut) {
          var c2 = camps.filter(function (y) { return y.id === choisie; })[0];
          var dejaMail = c2.statut === 'cloturee'; // une campagne rouverte ne renvoie pas le mail d'ouverture à ceux qui l'ont déjà reçu
          var textes = { ouverte: 'Ouvrir « ' + c2.nom + ' » ? Les gourmets pourront commander.' + (dejaMail ? '' : '\n\n📧 Le mail d’ouverture partira tout de suite ' + phraseMail(invites(c2.exclus)) + '.'), cloturee: 'Clôturer « ' + c2.nom + ' » maintenant ? Les gourmets ne pourront plus commander.',
            terminee: 'Terminer « ' + c2.nom + ' » ? Elle sera archivée.' };
          if (!window.confirm(textes[d.statut])) return;
          var corps2 = { statut: d.statut };
          if (d.statut === 'cloturee') corps2.cloture = new Date().toISOString();
          if (d.statut === 'ouverte' && new Date(c2.cloture) <= new Date()) { toast('Repoussez d’abord la fin de commande, puis enregistrez.'); return; }
          if (d.statut === 'ouverte' && (!c2.ouverture || new Date(c2.ouverture) > new Date())) corps2.ouverture = new Date().toISOString();
          api('campagnes?id=eq.' + c2.id, { method: 'PATCH', body: corps2 }).then(function () { return recharger('Statut mis à jour'); }).catch(echec);
        }
      };
    });
  }

  window.FJP_VUES.campagnes = vueCampagnes;
})();
