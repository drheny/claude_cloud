# Dashboard Instagram · @pediatre_heni_dridi

Dashboard **local, en lecture seule** : il lit l'API Graph d'Instagram et ne publie, ne modifie et ne supprime rien.
Aucune base de données, cache API de 15 minutes, interface en français, fuseau Africa/Tunis.

## Lancer

```bash
npm install
cp .env.example .env      # puis remplir (voir « Obtenir le token »)
npm run dev               # http://localhost:3000
```

Pour voir l'interface sans token (données **fictives**, bandeau « MODE DÉMO » toujours affiché) : `npm run demo`.

Si le token est absent, expiré ou refusé, la page s'affiche quand même avec un message clair
(« Token expiré, relancer refresh-token.sh ») et le planning reste utilisable.

## Obtenir le token

Prérequis : compte Instagram **professionnel** relié à la Page Facebook « Cabinet de Pédiatrie Dr Heni Dridi ».

1. Va sur [developers.facebook.com](https://developers.facebook.com) avec `dr.heny@gmail.com` → **Créer une app** → type **Business**.
2. Ajoute le produit **Instagram Graph API**. Permissions à demander, **lecture seule** :
   `instagram_basic`, `instagram_manage_insights`, `pages_show_list`, `pages_read_engagement`.
   N'ajoute **pas** `instagram_content_publish` ni `pages_manage_posts` : ce dashboard ne publie rien, et un token sans droit d'écriture ne peut pas être détourné pour publier.
3. Dans **Graph API Explorer**, sélectionne ton app, coche ces permissions, génère un **token utilisateur court (1 h)**.
4. Note l'**ID** et le **secret** de l'app (Paramètres de l'app → Informations de base), puis lance le script de renouvellement : il échange le token court contre un token long (60 jours), récupère le token Page et l'ID Instagram Business, et écrit tout dans `.env` :
   ```bash
   # dans .env, renseigne d'abord :
   #   IG_APP_ID=...   IG_APP_SECRET=...   IG_ACCESS_TOKEN=<token court de l'étape 3>
   bash scripts/refresh-token.sh
   ```
5. Vérifie que `.env` contient `IG_ACCESS_TOKEN`, `IG_USER_ID` et `IG_PAGE_ACCESS_TOKEN`, puis `npm run dev`.

Sécurité : `.env` est dans `.gitignore` et n'est jamais commité. Le token reste côté serveur : il n'apparaît ni dans l'interface, ni dans les logs, ni dans les URL (il est envoyé dans l'en-tête `Authorization`). Le serveur n'écoute que sur `127.0.0.1`.

## Renouveler le token

```bash
bash scripts/refresh-token.sh      # ou : npm run refresh-token
```

À faire **avant 60 jours** (mets un rappel calendrier à J+45). Le script échange le token actuel contre un nouveau,
met à jour `.env`, puis il suffit de redémarrer `npm run dev`.
Si le token a déjà expiré, il ne peut plus être échangé : refais les étapes 3 et 4.

## Planning Reels Studio

- Les 20 Reels s'affichent avec N°, titre, date (mardi/samedi 18 h) et statut **À poster / Posté**.
- **Source** : si `Planning Reels.xlsx` est présent (dans `data/`, à la racine, ou via `PLANNING_XLSX=` dans `.env`), il est importé au premier lancement. Colonnes reconnues par leur en-tête : `N°`, `Titre`, `Date`, `Statut`. Sinon, un calendrier par défaut est proposé.
- **Modifier les dates** : directement dans le tableau du dashboard (titre, date, statut, ajout/suppression). L'enregistrement est automatique dans `data/planning.json` (non commité).
- **Réimporter le .xlsx** : bouton « Réimporter le .xlsx » (remplace le planning actuel), visible quand le fichier existe.
- Pour repartir de zéro : supprime `data/planning.json`.

## Ce que montre le dashboard

- **En 5 secondes** : abonnés (+ variation), top 3 des Reels des 30 derniers jours, prochaine Reel à poster.
- **Vue d'ensemble** (7 / 28 / 90 jours) : reach, vues, interactions, sauvegardes, partages, profil visité, clics sur le lien, courbe vues + reach par jour.
- **Lecture et conseils de marque** : cadence, sauvegardes/reach, partages/reach, meilleur Reel vs médiane, conversion en abonnés. Les seuils sont des repères indicatifs, à remplacer par tes propres médianes.
- **Top 10 Reels** triable par vues, sauvegardes ou interactions. Un Reel en collaboration dont les insights renvoient `media_not_found` s'affiche avec « Insights non disponibles » au lieu de faire planter la page.
- **Audience** : âge, genre, villes, heures d'activité (si l'API les fournit ; Meta exige 100 abonnés minimum).

Limites connues de l'API : `follower_count` n'est disponible que sur 30 jours (la variation d'abonnés affiche sa fenêtre réelle) ; pour 90 jours, le reach est la somme de fenêtres de 30 jours, pas un compte unique sur 90 jours ; les 50 derniers médias seulement sont analysés.

## Tests

```bash
npm test
```

## Structure

```
server.js            serveur local + API JSON (GET Instagram uniquement)
lib/graph.js         client Graph API (token dans l'en-tête, erreurs typées)
lib/instagram.js     construction du payload, tolérance aux pannes partielles
lib/advice.js        lecture analytique et conseils
lib/planning.js      planning (.xlsx / JSON)
lib/demo.js          données fictives (DEMO=1)
public/              interface (HTML, CSS, JS sans build)
scripts/             refresh-token.sh / .mjs
```
