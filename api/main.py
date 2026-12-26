# -*- coding: utf-8 -*-
"""
API du Projet 3 : scoring de credit ivoirien.

Elle charge les donnees et le modele UNE SEULE FOIS au demarrage, puis expose des
routes JSON consommees par l'interface React (dossier web/).

Lancer depuis la racine du projet :
    uvicorn api.main:app --reload --port 8000
"""
import json
import sqlite3
import threading
import time
from contextlib import asynccontextmanager
from pathlib import Path

import numpy as np
import pandas as pd
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field
from sklearn.preprocessing import StandardScaler

# TensorFlow est optionnel : sans lui, seule la route /api/predict est indisponible
try:
    import tensorflow as tf

    TF_AVAILABLE = True
except ImportError:
    TF_AVAILABLE = False

# ---------------------------------------------------------------------------
# Chemins et constantes
# ---------------------------------------------------------------------------
ROOT = Path(__file__).resolve().parent.parent
DATA_PATH = ROOT / "data" / "cs-training.csv"
MODEL_PATH = ROOT / "models" / "best_model.keras"
FEATURES_PATH = ROOT / "data" / "features.json"
WEB_DIST = ROOT / "web" / "dist"

FX_USD_FCFA = 600  # 1 USD = 600 FCFA
SMIC_FCFA = 75_000  # SMIC mensuel en Cote d'Ivoire
THRESHOLD_RECOMMENDED = 0.40

C30 = "NumberOfTime30-59DaysPastDueNotWorse"
C60 = "NumberOfTime60-89DaysPastDueNotWorse"
C90 = "NumberOfTimes90DaysLate"

# Ordre par defaut des 14 variables si data/features.json est introuvable
DEFAULT_FEATURES = [
    "RevolvingUtilizationOfUnsecuredLines", "age", C30, "DebtRatio",
    "MonthlyIncome_FCFA", "NumberOfOpenCreditLinesAndLoans", C90,
    "NumberRealEstateLoansOrLines", C60, "NumberOfDependents",
    "categorie_revenu", "total_retards", "client_risque", "revenu_par_dependant",
]

# Resultats d'entrainement (notebook 04_deep_learning)
AUC_BY_MODEL = [
    {"name": "Régression logistique", "auc": 0.8471},
    {"name": "XGBoost", "auc": 0.8664},
    {"name": "Réseau de neurones", "auc": 0.8687},
]
N_TEST = 30_000
DEFAULT_RATE_TEST = 0.0668
THRESHOLDS = [
    {"threshold": 0.30, "recall": 0.90, "blocked": 10553},
    {"threshold": 0.40, "recall": 0.84, "blocked": 7518},
    {"threshold": 0.50, "recall": 0.77, "blocked": 5322},
    {"threshold": 0.60, "recall": 0.68, "blocked": 3499},
    {"threshold": 0.70, "recall": 0.58, "blocked": 2163},
]

SQL_PRESETS = [
    {
        "id": "age",
        "label": "Défaut par tranche d'âge",
        "sql": """SELECT
    CASE
        WHEN age < 25 THEN 'Moins de 25 ans'
        WHEN age < 35 THEN '25-34 ans'
        WHEN age < 45 THEN '35-44 ans'
        WHEN age < 55 THEN '45-54 ans'
        WHEN age < 65 THEN '55-64 ans'
        ELSE '65 ans et plus'
    END AS tranche_age,
    COUNT(*) AS clients,
    SUM(SeriousDlqin2yrs) AS defauts,
    ROUND(100.0 * AVG(SeriousDlqin2yrs), 2) AS taux_defaut_pct
FROM clients
GROUP BY tranche_age
ORDER BY MIN(age)""",
    },
    {
        "id": "retards",
        "label": "Effet des retards de paiement",
        "sql": """WITH base AS (
    SELECT
        SeriousDlqin2yrs AS defaut,
        NumberOfTime30_59DaysPastDueNotWorse
        + NumberOfTime60_89DaysPastDueNotWorse
        + NumberOfTimes90DaysLate AS retards
    FROM clients
)
SELECT
    CASE
        WHEN retards = 0 THEN 'Aucun retard'
        WHEN retards <= 2 THEN '1 à 2 retards'
        WHEN retards <= 5 THEN '3 à 5 retards'
        ELSE '6 retards et plus'
    END AS categorie_retards,
    COUNT(*) AS clients,
    ROUND(100.0 * AVG(defaut), 2) AS taux_defaut_pct
FROM base
GROUP BY categorie_retards
ORDER BY MIN(retards)""",
    },
    {
        "id": "revenu",
        "label": "Défaut selon le revenu (FCFA)",
        "sql": """SELECT
    CASE
        WHEN MonthlyIncome_FCFA < 75000 THEN 'Moins de 75 000 FCFA'
        WHEN MonthlyIncome_FCFA < 225000 THEN '75 000 à 225 000 FCFA'
        WHEN MonthlyIncome_FCFA < 700000 THEN '225 000 à 700 000 FCFA'
        ELSE 'Plus de 700 000 FCFA'
    END AS tranche_revenu,
    COUNT(*) AS clients,
    ROUND(AVG(MonthlyIncome_FCFA), 0) AS revenu_moyen_fcfa,
    ROUND(100.0 * AVG(SeriousDlqin2yrs), 2) AS taux_defaut_pct
FROM clients
WHERE income_missing = 0
GROUP BY tranche_revenu
ORDER BY MIN(MonthlyIncome_FCFA)""",
    },
]

MAX_SQL_ROWS = 500
SQL_TIMEOUT_SECONDS = 3
SQL_LOCK = threading.Lock()  # une seule requete SQL a la fois sur la connexion partagee

STATE = {}  # donnees, modele et scaler charges au demarrage


# ---------------------------------------------------------------------------
# Donnees et variables
# ---------------------------------------------------------------------------
def add_features(data):
    """Ajoute les 4 variables construites au notebook 03 (meme logique partout)."""
    data = data.copy()
    # Categories de revenu : <75k, 75k-225k, 225k-700k, >700k FCFA
    data["categorie_revenu"] = pd.cut(
        data["MonthlyIncome_FCFA"],
        bins=[-np.inf, SMIC_FCFA, 3 * SMIC_FCFA, 700_000, np.inf],
        labels=False,
        right=False,
    ).astype(int)
    data["total_retards"] = data[C30] + data[C60] + data[C90]
    data["client_risque"] = (data[C90] > 0).astype(int)
    data["revenu_par_dependant"] = data["MonthlyIncome_FCFA"] / (
        data["NumberOfDependents"] + 1
    )
    return data


def load_dataframe():
    """Charge et nettoie cs-training.csv, puis convertit les revenus en FCFA."""
    if not DATA_PATH.exists():
        raise RuntimeError(f"Fichier introuvable : {DATA_PATH}")
    df = pd.read_csv(DATA_PATH)
    if "Unnamed: 0" in df.columns:
        df = df.drop(columns="Unnamed: 0")
    df = df[df["age"] > 0].copy()  # un client avec age = 0 est aberrant
    df["income_missing"] = df["MonthlyIncome"].isna()  # trace avant imputation
    df["MonthlyIncome"] = df["MonthlyIncome"].fillna(df["MonthlyIncome"].median())
    df["NumberOfDependents"] = df["NumberOfDependents"].fillna(
        df["NumberOfDependents"].median()
    )
    df["MonthlyIncome"] = df["MonthlyIncome"].clip(upper=50_000)
    df["RevolvingUtilizationOfUnsecuredLines"] = df[
        "RevolvingUtilizationOfUnsecuredLines"
    ].clip(upper=1)
    df["DebtRatio"] = df["DebtRatio"].clip(upper=10)
    df["MonthlyIncome_FCFA"] = df["MonthlyIncome"] * FX_USD_FCFA
    return add_features(df)


def load_features():
    """Liste des variables dans l'ordre attendu par le modele."""
    if FEATURES_PATH.exists():
        content = json.loads(FEATURES_PATH.read_text(encoding="utf-8"))
        if isinstance(content, dict):
            content = content.get("features", list(content.keys()))
        return list(content)
    return DEFAULT_FEATURES


def build_overview(df):
    """Tous les chiffres de la page 'Vue d'ensemble', calcules une seule fois."""
    n = len(df)
    default_rate = float(df["SeriousDlqin2yrs"].mean() * 100)
    declared = df.loc[~df["income_missing"], "MonthlyIncome_FCFA"]
    median_income = float(declared.median())

    counts = df["SeriousDlqin2yrs"].value_counts()
    outcome = [
        {"label": "Remboursé", "count": int(counts.get(0, 0))},
        {"label": "Défaut grave", "count": int(counts.get(1, 0))},
    ]
    for item in outcome:
        item["share"] = item["count"] / n * 100

    age_groups = pd.cut(
        df["age"],
        bins=[0, 25, 35, 45, 55, 65, 200],
        labels=["Moins de 25", "25-34", "35-44", "45-54", "55-64", "65 et plus"],
        right=False,
    )
    age_rate = df.groupby(age_groups, observed=True)["SeriousDlqin2yrs"].mean() * 100
    age = [{"label": str(k), "rate": float(v)} for k, v in age_rate.items()]

    # Histogramme des revenus declares (en millions de FCFA), coupe au 99e percentile
    shown = declared[declared <= declared.quantile(0.99)] / 1_000_000
    counts_hist, edges = np.histogram(shown, bins=40)
    income_bins = [
        {"x": float((edges[i] + edges[i + 1]) / 2), "count": int(c)}
        for i, c in enumerate(counts_hist)
    ]

    delay_groups = pd.cut(
        df["total_retards"],
        bins=[-1, 0, 2, 5, np.inf],
        labels=["Aucun retard", "1 à 2", "3 à 5", "6 et plus"],
    )
    delay_rate = (
        df.groupby(delay_groups, observed=True)["SeriousDlqin2yrs"].mean() * 100
    )
    delays = [{"label": str(k), "rate": float(v)} for k, v in delay_rate.items()]

    severe = float(df.loc[df[C90] > 0, "SeriousDlqin2yrs"].mean() * 100)
    clean = float(df.loc[df["total_retards"] == 0, "SeriousDlqin2yrs"].mean() * 100)

    return {
        "kpis": {
            "clients": n,
            "default_rate": default_rate,
            "median_income": median_income,
            "median_vs_smic": median_income / SMIC_FCFA,
            "mean_age": float(df["age"].mean()),
        },
        "outcome": outcome,
        "age": age,
        "age_average": default_rate,
        "income": {"bins": income_bins, "smic_millions": SMIC_FCFA / 1_000_000},
        "delays": delays,
        "insight": {
            "worst_age": str(age_rate.idxmax()),
            "worst_age_rate": float(age_rate.max()),
            "severe_rate": severe,
            "clean_rate": clean,
            "multiplier": severe / clean if clean else None,
        },
    }


def build_sql_connection(df):
    """Base SQLite en memoire (table clients), ouverte en lecture seule."""
    table = df.copy()
    table.columns = [c.replace("-", "_") for c in table.columns]
    conn = sqlite3.connect(":memory:", check_same_thread=False)
    table.to_sql("clients", conn, index=False)
    conn.execute("PRAGMA query_only = ON")  # aucune ecriture possible ensuite
    return conn


# ---------------------------------------------------------------------------
# Demarrage
# ---------------------------------------------------------------------------
@asynccontextmanager
async def lifespan(app):
    df = load_dataframe()
    features = load_features()
    missing = [f for f in features if f not in df.columns]
    if missing:
        raise RuntimeError(f"Variables introuvables dans les donnees : {missing}")
    STATE["df"] = df
    STATE["features"] = features
    # Le scaler est ajuste sur les donnees nettoyees (comme a l'entrainement)
    STATE["scaler"] = StandardScaler().fit(df[features])
    STATE["model"] = (
        tf.keras.models.load_model(MODEL_PATH)
        if TF_AVAILABLE and MODEL_PATH.exists()
        else None
    )
    STATE["overview"] = build_overview(df)
    STATE["sql"] = build_sql_connection(df)
    yield
    STATE.clear()


app = FastAPI(title="CreditScore CI", version="1.0.0", lifespan=lifespan)
app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173", "http://127.0.0.1:5173"],
    allow_methods=["*"],
    allow_headers=["*"],
)


# ---------------------------------------------------------------------------
# Schemas de requete (Pydantic valide automatiquement les bornes)
# ---------------------------------------------------------------------------
class ClientProfile(BaseModel):
    age: int = Field(35, ge=18, le=90)
    income_fcfa: float = Field(1_000_000, ge=0, le=30_000_000)
    dependents: int = Field(1, ge=0, le=15)
    debt_ratio: float = Field(0.30, ge=0, le=10)
    utilization: float = Field(0.25, ge=0, le=1)
    open_credits: int = Field(5, ge=0, le=50)
    real_estate: int = Field(1, ge=0, le=15)
    late_30: int = Field(0, ge=0, le=20)
    late_60: int = Field(0, ge=0, le=20)
    late_90: int = Field(0, ge=0, le=20)


class SqlRequest(BaseModel):
    query: str = Field(..., max_length=5000)


# ---------------------------------------------------------------------------
# Logique de decision
# ---------------------------------------------------------------------------
def decision_for(prob):
    """Zones : accorde sous 30 %, vigilance jusqu'a 60 %, refuse au-dela."""
    if prob < 0.30:
        return {
            "key": "granted",
            "label": "Crédit accordé",
            "advice": "Risque faible estimé. Le dossier peut suivre le circuit d'instruction habituel.",
        }
    if prob < 0.60:
        return {
            "key": "watch",
            "label": "Vigilance requise",
            "advice": "Risque intermédiaire. Une instruction approfondie est conseillée : "
            "justificatifs de revenus, garanties ou montant réduit.",
        }
    return {
        "key": "refused",
        "label": "Crédit refusé",
        "advice": "Risque élevé estimé. Un refus, ou une restructuration de la demande, est recommandé.",
    }


def attention_points(p: ClientProfile):
    """Regles simples, independantes du modele, pour situer le dossier."""
    points = []
    if p.late_90 > 0:
        points.append(
            "Retard de paiement de 90 jours ou plus : c'est le signal le plus "
            "fortement associé au défaut dans les données."
        )
    if p.late_30 + p.late_60 + p.late_90 >= 3:
        points.append("Au moins 3 retards de paiement au total.")
    if p.debt_ratio > 0.5:
        points.append("Ratio d'endettement supérieur à 50 % du revenu.")
    if p.utilization > 0.75:
        points.append("Plus de 75 % des lignes de crédit déjà utilisées.")
    if p.income_fcfa < SMIC_FCFA:
        points.append("Revenu mensuel inférieur au SMIC (75 000 FCFA).")
    return points


def predict_probability(p: ClientProfile):
    """Probabilite de defaut estimee par le reseau de neurones."""
    row = {
        "RevolvingUtilizationOfUnsecuredLines": p.utilization,
        "age": p.age,
        C30: p.late_30,
        "DebtRatio": p.debt_ratio,
        "MonthlyIncome": p.income_fcfa / FX_USD_FCFA,
        "MonthlyIncome_FCFA": p.income_fcfa,
        "NumberOfOpenCreditLinesAndLoans": p.open_credits,
        C90: p.late_90,
        "NumberRealEstateLoansOrLines": p.real_estate,
        C60: p.late_60,
        "NumberOfDependents": p.dependents,
    }
    frame = add_features(pd.DataFrame([row]))
    x = STATE["scaler"].transform(frame[STATE["features"]])
    return float(STATE["model"].predict(x, verbose=0)[0][0])


# ---------------------------------------------------------------------------
# Routes
# ---------------------------------------------------------------------------
@app.get("/api/health")
def health():
    return {
        "status": "ok",
        "model_loaded": STATE.get("model") is not None,
        "clients": len(STATE["df"]),
    }


@app.get("/api/overview")
def overview():
    return STATE["overview"]


@app.post("/api/predict")
def predict(profile: ClientProfile):
    if STATE.get("model") is None:
        raise HTTPException(
            503,
            "Modèle indisponible : vérifiez models/best_model.keras et l'installation de TensorFlow.",
        )
    prob = predict_probability(profile)
    return {
        "probability": prob,
        "decision": decision_for(prob),
        "thresholds": [
            {
                "threshold": t,
                "granted": prob < t,
                "recommended": t == THRESHOLD_RECOMMENDED,
            }
            for t in (0.30, 0.40, 0.50, 0.60)
        ],
        "points": attention_points(profile),
    }


@app.get("/api/performance")
def performance():
    expected_defaults = N_TEST * DEFAULT_RATE_TEST
    thresholds = [
        {
            **t,
            # Precision estimee = defauts detectes / dossiers bloques
            "precision": t["recall"] * expected_defaults / t["blocked"],
            "recommended": t["threshold"] == THRESHOLD_RECOMMENDED,
        }
        for t in THRESHOLDS
    ]
    return {
        "auc": AUC_BY_MODEL,
        "thresholds": thresholds,
        "n_test": N_TEST,
        "expected_defaults": round(expected_defaults),
    }


@app.get("/api/sql/presets")
def sql_presets():
    return SQL_PRESETS


@app.post("/api/sql/run")
def sql_run(request: SqlRequest):
    query = request.query.strip().rstrip(";").strip()
    if not query.lower().startswith(("select", "with")) or ";" in query:
        raise HTTPException(
            400,
            "Seules les requêtes de lecture (SELECT ou WITH), en une seule instruction, sont acceptées.",
        )
    start = time.perf_counter()
    deadline = start + SQL_TIMEOUT_SECONDS
    with SQL_LOCK:
        conn = STATE["sql"]
        # Coupe les requetes trop longues (le handler est appele tous les 10 000 pas)
        conn.set_progress_handler(
            lambda: 1 if time.perf_counter() > deadline else 0, 10_000
        )
        try:
            cursor = conn.execute(query)
            columns = [d[0] for d in cursor.description]
            rows = cursor.fetchmany(MAX_SQL_ROWS + 1)
        except sqlite3.Error as error:
            raise HTTPException(400, f"Erreur dans la requête : {error}")
        finally:
            conn.set_progress_handler(None, 0)
    truncated = len(rows) > MAX_SQL_ROWS
    return {
        "columns": columns,
        "rows": [list(r) for r in rows[:MAX_SQL_ROWS]],
        "truncated": truncated,
        "elapsed_ms": round((time.perf_counter() - start) * 1000, 1),
    }


# ---------------------------------------------------------------------------
# Interface React compilee (npm run build) servie par la meme API
# ---------------------------------------------------------------------------
if WEB_DIST.exists():
    app.mount("/assets", StaticFiles(directory=WEB_DIST / "assets"), name="assets")

    @app.get("/{path:path}")
    def spa(path: str):
        if path.startswith("api/"):
            raise HTTPException(404, "Route inconnue")
        candidate = WEB_DIST / path
        if path and candidate.is_file():
            return FileResponse(candidate)
        return FileResponse(WEB_DIST / "index.html")
