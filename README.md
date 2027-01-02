# 🎯 Fléchettes V4

Application web progressive (PWA) de suivi et d'animation de parties de fléchettes, conçue pour mobile (iOS / Android) et utilisable **100 % hors-ligne**.  
Architecture **ES Modules native**, **zéro dépendance externe**, sans backend ni compte requis.

---

## 🎮 Modes de jeu

* **501 / 301** — Solo, multi ou en équipes, Straight Out / Double Out, manches multiples, suggestions de checkout.
* **Cricket** — Classique ou Cut-Throat, calcul du MPR en direct.
* **Tour de l'Horloge** — Classique ou Rapide (avec ou sans Bulle finale).
* **Duel 3 fléchettes** — Règles personnalisables (manches gagnantes, 2 d'écart, règle Bulle, variante **Bonus / Malus**).
* **Boxe** — Combat par rounds à PV, coups critiques, double K.O., variante **Bonus / Malus**.
* **Bataille navale** — Placement de flotte sur la cible, tirs de précision et Bulle radar.
* **Décathlon Party** — 200 épreuves variées (2 à 8 joueurs, 5 à 10 manches) avec anti-répétition.
* **Mini-Golf** — Parcours 9 ou 18 trous, Stroke Play ou Skins, obstacles et feuille de score complète.
* **Bowling** — 5 ou 10 manches, piste animée, gestion complète des Strikes, Spares, rigoles et 10e manche.
* **Entraînement** — Drills dédiés (Doubles, Sniper, cible interactive tactile) avec suivi des métriques.

### Variante ⚡💀 Bonus / Malus (Duel & Boxe)
À chaque manche/round, un secteur **Bonus calibré (1–13)** est tiré aléatoirement et pris en sandwich entre ses **2 secteurs voisins directs sur la cible**, qui deviennent des **Malus à 0 pt**.

---

## ✨ Fonctionnalités

* **Bots intégrés** (3 niveaux : Novice, Intermédiaire, Expert) disponibles sur les modes compatibles.
* **Statistiques complètes** : victoires, podiums, moyennes, records, **Face-à-face (H2H)** et historique des 20 derniers matchs.
* **Sauvegarde & reprise automatique** d'une partie en cours + **Annuler (Undo)** multi-coups.
* **Export / Import JSON** des profils, statistiques et historiques (fusion intelligente ou remplacement).
* **Mode hors-ligne natif** via Service Worker (`sw.js`) avec mise à jour automatique sans perte de données.

---

## 📱 Installation (PWA)

1. Ouvrir l'application depuis **Safari (iOS)** ou **Chrome (Android)**.
2. Choisir **Partager → Sur l'écran d'accueil** (iOS) ou **Installer l'application** (Android).
3. L'application s'exécute en plein écran (`standalone`) et fonctionne sans connexion réseau.

---

## 🛠️ Développement & Tests

Aucun bundler ni `npm install` requis.

### Lancer en local
Servir la racine du dépôt avec n'importe quel serveur HTTP statique :

```bash
python3 -m http.server 8080