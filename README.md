# CreditScore CI : scoring de crédit par Deep Learning, adapté à la Côte d'Ivoire

Une banque doit décider d'accorder ou non un crédit. Ce projet estime la probabilité qu'un client
fasse défaut dans les deux ans, avec un réseau de neurones, puis la présente dans un tableau de bord
interactif (interface React et API FastAPI).

Les données sont adaptées au contexte ivoirien : montants en **FCFA** (1 USD = 600 FCFA), repère du
**SMIC à 75 000 FCFA par mois**, et un seuil de décision choisi pour un compromis réaliste entre
risque bancaire et inclusion financière.

## Aperçu

| Vue d'ensemble | Simulateur de crédit |
|---|---|
| ![Vue d'ensemble](docs/screenshots/overview.png) | ![Simulateur](docs/screenshots/simulator.png) |

![Performance des modèles](docs/screenshots/performance.png)

## Résultats

Trois modèles comparés sur 30 000 clients de test :

| Modèle | AUC |
|---|---|
| Régression logistique (référence) | 0,8471 |
| XGBoost | 0,8664 |
| **Réseau de neurones** | **0,8687** |

L'écart entre modèles est faible : le **choix du seuil de décision** pèse davantage. Pour le réseau de
neurones (environ 2 004 défauts attendus dans l'échantillon de test) :

| Seuil | Défauts détectés (rappel) | Précision estimée | Dossiers bloqués |
|---|---|---|---|
| 0,30 | 90 % | 17 % | 10 553 |
| **0,40 (retenu)** | **84 %** | **22 %** | **7 518** |
| 0,50 | 77 % | 29 % | 5 322 |
| 0,60 | 68 % | 39 % | 3 499 |
| 0,70 | 58 % | 54 % | 2 163 |

Le seuil de 0,40 détecte 84 % des défauts tout en laissant passer la majorité des bons clients. Un seuil
plus bas bloquerait trop de dossiers sains, ce qui freinerait l'accès au crédit.
(La précision est estimée à partir du rappel arrondi et du nombre de défauts attendus.)

### Ce que révèlent les données

- Seulement **6,68 %** des clients font défaut : le jeu de données est fortement déséquilibré.
- Un client ayant des **retards graves (90 jours et plus)** fait défaut dans **41,64 %** des cas, contre
  **3,05 %** sans retard : un risque multiplié par environ 14.
- Les 25-34 ans présentent le taux de défaut le plus élevé de l'analyse SQL (**11,26 %**).

## Démarche

| Étape | Notebook | Contenu |
|---|---|---|
| 1 | `01_exploration` | Analyse exploratoire, conversion des revenus en FCFA, constat du déséquilibre |
| 2 | `02_sql_exploration` | Base SQLite, requêtes SQL (taux de défaut par âge, effet des retards) |
| 3 | `03_preprocessing` | Nettoyage, imputation par la médiane, création de 4 variables, normalisation, découpage 80/20 |
| 4 | `04_deep_learning` | Réseau de neurones, comparaison avec deux modèles, analyse des seuils |

### Choix techniques

- **Déséquilibre des classes** : poids de classe (`{0: 0,5358, 1: 7,4803}`) plutôt que SMOTE, pour ne pas
  fabriquer de clients artificiels. On évalue avec l'AUC et le rappel, pas avec l'accuracy (un modèle qui
  répondrait toujours "il remboursera" aurait 93 % d'accuracy sans aucune utilité).
- **Valeurs manquantes** : revenu manquant pour 19,8 % des clients, imputé par la médiane (robuste aux
  valeurs extrêmes).
- **Variables construites** : `categorie_revenu` (repères SMIC), `total_retards`, `client_risque`,
  `revenu_par_dependant`.
- **Réseau de neurones** : 3 couches cachées (128, 64, 32), BatchNormalization et Dropout contre le
  surapprentissage, arrêt anticipé (meilleure époque : 28 sur 38).

## Le tableau de bord

```
Navigateur (React)  <-- JSON -->  API FastAPI  -->  modèle Keras + données
   web/                              api/             models/  data/
```

- **Vue d'ensemble** : indicateurs et graphiques animés du portefeuille.
- **Simulateur de crédit** : la probabilité de défaut se recalcule en direct à chaque changement du
  formulaire, avec jauge, décision (accordé, vigilance, refusé) et points d'attention.
- **Performance des modèles** : comparaison des AUC et choix du seuil.
- **Analyse SQL** : éditeur de requêtes sur la table `clients`, en lecture seule (une instruction
  `SELECT` ou `WITH`, limite de 3 secondes et de 500 lignes).

## Installation et lancement

Prérequis : Python 3.11 ou plus, Node.js (version LTS).

```bash
# 1. Données : télécharger cs-training.csv (Give Me Some Credit, Kaggle) dans data/
#    https://www.kaggle.com/c/GiveMeSomeCredit

# 2. Environnement Python et API
python -m venv .venv
.venv\Scripts\Activate.ps1          # Windows PowerShell
pip install -r api/requirements.txt
uvicorn api.main:app --reload --port 8000

# 3. Interface (dans un second terminal)
cd web
npm install
npm run dev                         # http://localhost:5173
```

Pour un seul serveur : `npm run build` dans `web/`, puis `uvicorn api.main:app --port 8000`
(l'API sert alors l'interface sur http://localhost:8000). La documentation automatique de l'API est
disponible sur `/docs`.

## Structure du dépôt

```
api/            API FastAPI (chargement du modèle, routes JSON)
web/            Interface React (Vite, Recharts)
notebooks/      01 exploration, 02 SQL, 03 préparation, 04 Deep Learning
data/           cs-training.csv, features.json
models/         best_model.keras
reports/        graphiques de l'analyse exploratoire
```

## Limites

- **Données américaines** : les revenus viennent de dollars convertis en FCFA. Leur médiane (environ
  3,2 M FCFA) ne reflète pas la réalité ivoirienne ; un revenu très bas est jugé plus risqué qu'il ne le
  serait avec des données locales. Un modèle de production exigerait des données de banques ivoiriennes.
- **Probabilités non calibrées** : l'entraînement avec poids de classe fait surestimer la fréquence de
  défaut (6,68 %). La probabilité sert à classer les dossiers, pas à prédire un taux exact.
- **Pas d'explicabilité par client** : les points d'attention du simulateur sont des règles simples,
  indépendantes du modèle.

## Pistes d'amélioration

- Calibrer les probabilités (régression isotonique ou de Platt).
- Expliquer chaque décision avec SHAP.
- Valider sur des données locales et ajouter des variables propres au contexte ivoirien (mobile money, etc.).
- Conteneuriser avec Docker et déployer en ligne.

## Auteur

**Ange Kouassi**, étudiant en Master 1 Data Science et IA, Côte d'Ivoire.
GitHub : [ange-Kouassi](https://github.com/ange-Kouassi)
