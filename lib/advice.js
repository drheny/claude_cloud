// Lecture analytique + conseils de branding, calculés à partir des données.
// Les seuils sont des repères indicatifs, à remplacer par TES médianes une fois l'historique constitué.
const median = (a) => {
  if (!a.length) return 0;
  const s = [...a].sort((x, y) => x - y);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};
const pct = (x) => `${(x * 100).toFixed(1).replace('.', ',')} %`;
const short = (t = '') => (t.split('\n')[0] || 'sans titre').slice(0, 48);

export function buildAdvice({ media, totals, followerDelta, days }) {
  const out = [];
  const now = Date.now();
  const reels = media.filter((m) => m.product === 'REELS');
  const last30 = reels.filter((m) => now - new Date(m.timestamp).getTime() <= 30 * 86400000);
  // Ratios et comparaisons : fenêtre choisie (min. 30 j), élargie à 90 j si moins de 3 Reels mesurés.
  const inWindow = (d) => reels.filter((m) => now - new Date(m.timestamp).getTime() <= d * 86400000 && m.insights);
  let span = Math.max(days, 30);
  let withIns = inWindow(span);
  if (withIns.length < 3 && span < 90) { span = 90; withIns = inWindow(span); }

  // 1. Cadence (objectif : mardi + samedi = 8 à 9 Reels / 30 j)
  if (last30.length < 7) {
    out.push({
      tone: 'warn', title: `Cadence : ${last30.length} Reel${last30.length > 1 ? 's' : ''} sur 30 jours`,
      text: 'Objectif mardi + samedi : 8 à 9 par mois. Ta croissance dépend d\'abord de la régularité : tourne par lots de 4, programme à l\'avance, et accepte une version à 80 % plutôt que zéro.',
    });
  } else {
    out.push({ tone: 'ok', title: `Cadence tenue : ${last30.length} Reels sur 30 jours`, text: 'Le rythme est là. Garde-le, c\'est ton premier actif de marque personnelle : les mamans reviennent si elles savent quand tu publies.' });
  }

  if (withIns.length >= 3) {
    const reach = withIns.reduce((s, m) => s + (m.insights.reach || 0), 0);
    const saves = withIns.reduce((s, m) => s + (m.insights.saved || 0), 0);
    const shares = withIns.reduce((s, m) => s + (m.insights.shares || 0), 0);

    // 2. Sauvegardes : le signal « contenu utile à garder »
    if (reach) {
      const sr = saves / reach;
      out.push(sr < 0.01
        ? { tone: 'warn', title: `Sauvegardes : ${pct(sr)} du reach sur ${span} j (repère : 1 à 3 %)`, text: 'On te regarde mais on ne te garde pas. Termine chaque Reel par un récap utile (3 signes d\'alerte, dose, quand consulter) et un appel précis : « Enregistre pour le jour où ça arrive à 3 h du matin ».' }
        : { tone: 'ok', title: `Sauvegardes : ${pct(sr)} du reach sur ${span} j`, text: 'Tes mamans gardent tes contenus : tu es perçue comme une référence. Transforme tes meilleurs sujets en carrousels « à garder ».' });
      const sh = shares / reach;
      out.push(sh < 0.005
        ? { tone: 'warn', title: `Partages : ${pct(sh)} du reach sur ${span} j (repère : 0,5 à 2 %)`, text: 'Le partage est ton moteur de croissance (une maman envoie à une autre maman). Ajoute un moment « envoie-le à celle qui en a besoin » et choisis des sujets qui rassurent ou qui corrigent une idée reçue.' }
        : { tone: 'ok', title: `Partages : ${pct(sh)} du reach sur ${span} j`, text: 'Bon signal de recommandation entre mamans. Garde ce ton rassurant et concret.' });
    }

    // 3. Meilleur Reel vs médiane
    const views = withIns.map((m) => m.insights.views || 0);
    const med = median(views);
    const best = [...withIns].sort((a, b) => (b.insights.views || 0) - (a.insights.views || 0))[0];
    if (med > 0 && best.insights.views >= 3 * med) {
      out.push({ tone: 'info', title: `Sur ${span} j, ton meilleur Reel fait ${(best.insights.views / med).toFixed(1).replace('.', ',')} × ta médiane`, text: `« ${short(best.caption)} » sort du lot. Ne le laisse pas orphelin : décline le sujet ou le format en série de 3 Reels et épingle-le en haut de ta grille.` });
    }
  }

  // 4. Conversion abonnés
  if (followerDelta != null && totals?.reach?.value) {
    const per1000 = (followerDelta / totals.reach.value) * 1000;
    out.push({
      tone: per1000 < 1 ? 'warn' : 'info',
      title: `Conversion : ${followerDelta >= 0 ? '+' : ''}${followerDelta} abonnés (${per1000.toFixed(1).replace('.', ',')} pour 1 000 comptes touchés)`,
      text: per1000 < 1
        ? 'On voit tes Reels mais on ne s\'abonne pas : le problème est dans la vitrine. Vérifie bio (qui tu aides + promesse), 3 Reels épinglés qui te présentent, et un appel à t\'abonner lié à une promesse (« chaque mardi et samedi : un réflexe pour… »).'
        : 'Ta vitrine convertit correctement. Pour accélérer, ajoute à chaque Reel un fil rouge de marque (même ouverture, même signature) pour que la maman te reconnaisse en 2 secondes.',
    });
  }

  if (!out.length) out.push({ tone: 'info', title: 'Pas assez de données', text: `Il faut au moins 3 Reels avec insights sur ${days} jours pour produire une lecture fiable.` });
  return out;
}
