import { useEffect, useState } from "react";
import { getHealth } from "./api";
import { Icon } from "./components/ui";
import { num } from "./format";
import Overview from "./pages/Overview";
import Performance from "./pages/Performance";
import Simulator from "./pages/Simulator";
import Sql from "./pages/Sql";

// Une seule liste decrit la navigation ET le bandeau de chaque page
const PAGES = [
  {
    id: "apercu",
    label: "Vue d'ensemble",
    icon: "grid",
    subtitle: "Le portefeuille de clients : qui fait défaut, et pourquoi.",
    component: Overview,
  },
  {
    id: "simulateur",
    label: "Simulateur de crédit",
    icon: "sliders",
    subtitle: "Évaluez le risque d'un dossier en direct avec le réseau de neurones.",
    component: Simulator,
  },
  {
    id: "performance",
    label: "Performance des modèles",
    icon: "chart",
    subtitle: "Trois modèles comparés, puis le choix du seuil de décision.",
    component: Performance,
  },
  {
    id: "sql",
    label: "Analyse SQL",
    icon: "database",
    subtitle: "Interrogez la table clients avec vos propres requêtes.",
    component: Sql,
  },
];

// La page active vit dans l'adresse (#/simulateur) : liens partageables, retour arriere fonctionnel
const pageFromHash = () => {
  const id = window.location.hash.replace("#/", "");
  return PAGES.find((p) => p.id === id) ?? PAGES[0];
};

export default function App() {
  const [page, setPage] = useState(pageFromHash);
  const [health, setHealth] = useState(null);

  useEffect(() => {
    const onHashChange = () => setPage(pageFromHash());
    window.addEventListener("hashchange", onHashChange);
    return () => window.removeEventListener("hashchange", onHashChange);
  }, []);

  useEffect(() => {
    getHealth()
      .then(setHealth)
      .catch(() => setHealth({ offline: true }));
  }, []);

  const Page = page.component;
  const status = !health
    ? { text: "Connexion à l'API", tone: "wait" }
    : health.offline
      ? { text: "API hors ligne", tone: "bad" }
      : health.model_loaded
        ? { text: "Modèle chargé", tone: "ok" }
        : { text: "Modèle indisponible", tone: "warn" };

  return (
    <div className="shell">
      <aside className="sidebar">
        <div className="brand">
          Credit<b>Score</b> CI
        </div>
        <div className="brand-sub">Analyse du risque de crédit en Côte d'Ivoire</div>

        <nav className="nav">
          {PAGES.map((p) => (
            <a key={p.id} href={`#/${p.id}`} className={p.id === page.id ? "active" : ""}>
              <Icon name={p.icon} />
              {p.label}
            </a>
          ))}
        </nav>

        <div className="side-facts">
          <div>
            Clients <span>{health?.clients ? num(health.clients) : "..."}</span>
          </div>
          <div>
            Taux de change <span>1 USD = 600 FCFA</span>
          </div>
          <div>
            SMIC <span>75 000 FCFA par mois</span>
          </div>
          <div>
            Meilleur AUC <span>0,8687</span>
          </div>
        </div>
      </aside>

      <main className="main">
        <header className="band">
          <div>
            <h1>{page.label}</h1>
            <p>{page.subtitle}</p>
          </div>
          <div className={`status ${status.tone}`}>
            <span className="dot" />
            {status.text}
          </div>
        </header>
        <div className="content">
          <Page key={page.id} />
        </div>
      </main>
    </div>
  );
}
