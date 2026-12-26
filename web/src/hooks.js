import { useEffect, useRef, useState } from "react";

// Charge des donnees au montage d'une page et expose { data, error, loading }
export function useFetch(loader) {
  const [state, setState] = useState({ data: null, error: null, loading: true });
  useEffect(() => {
    let cancelled = false;
    loader()
      .then((data) => !cancelled && setState({ data, error: null, loading: false }))
      .catch((error) => !cancelled && setState({ data: null, error, loading: false }));
    return () => {
      cancelled = true; // evite de mettre a jour une page deja quittee
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return state;
}

// Renvoie `value` avec un delai : evite un appel API a chaque pixel du slider
export function useDebounced(value, delay = 250) {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), delay);
    return () => clearTimeout(timer);
  }, [value, delay]);
  return debounced;
}

// Anime un nombre vers sa nouvelle valeur (compteur des cartes, jauge)
export function useAnimatedNumber(target, duration = 800, initial = target) {
  const [value, setValue] = useState(initial);
  const current = useRef(initial);
  useEffect(() => {
    const begin = current.current;
    const start = performance.now();
    let frame;
    const tick = (now) => {
      const t = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - t, 3); // ralentit en fin de course
      current.current = begin + (target - begin) * eased;
      setValue(current.current);
      if (t < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [target, duration]);
  return value;
}
