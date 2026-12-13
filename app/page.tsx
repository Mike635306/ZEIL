"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { ChangeEvent, FormEvent, ReactNode } from "react";

type WorkoutId = "A" | "B";
type BeforeInstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed"; platform: string }>;
};
type Exercise = {
  id: string;
  name: string;
  workout: WorkoutId;
  sets: number;
  reps: string;
  weight: number;
  rest: number;
  notes: string;
  image?: string;
  imageType?: string;
};
type WorkoutRecord = {
  id: string;
  workout: WorkoutId;
  date: string;
  duration: number;
  exerciseLogs: { exerciseId: string; name: string; weight: number; setsCompleted: number }[];
};
type AppData = { exercises: Exercise[]; records: WorkoutRecord[]; theme: "dark" | "light"; seedVersion?: number };

const EMPTY_DATA: AppData = { exercises: [], records: [], theme: "dark" };
const NAV_ITEMS = [
  ["overview", "Обзор", "⌂"],
  ["workouts", "Тренировки", "◉"],
  ["library", "Библиотека", "▤"],
  ["progress", "Прогресс", "⌁"],
  ["calendar", "Календарь", "▦"],
  ["settings", "Настройки", "⚙"],
] as const;
const DAYS = ["ПН", "ВТ", "СР", "ЧТ", "ПТ", "СБ", "ВС"];
const EXERCISE_TYPES = ["image/jpeg", "image/png", "image/webp", "image/gif"];
const WEDNESDAY_EXERCISES = [
  ["Разведение гантелей в наклоне", "photo_5258489470686798108_x.jpg"],
  ["Тяга верхнего блока узким хватом", "photo_5258489470686798109_x.jpg"],
  ["Тяга горизонтального блока сидя", "photo_5258489470686798111_m.jpg"],
  ["Сведение рук в кроссовере", "photo_5258489470686798113_x.jpg"],
  ["Тяга гантели одной рукой", "photo_5258489470686798114_m.jpg"],
  ["Подъём гантелей перед собой", "photo_5258489470686798115_x.jpg"],
  ["Отжимания на брусьях в тренажёре", "photo_5258489470686798116_x.jpg"],
  ["Жим штанги лёжа", "photo_5258489470686798117_x.jpg"],
  ["Жим гантелей на наклонной скамье", "photo_5258489470686798118_x.jpg"],
  ["Шраги с гантелями", "photo_5258489470686798119_x.jpg"],
  ["Махи гантелями в стороны", "photo_5258489470686798120_x.jpg"],
  ["Тяга верхнего блока прямыми руками", "photo_5258489470686798121_x.jpg"],
  ["Разгибание рук на блоке", "photo_5258489470686798122_x.jpg"],
  ["Сгибание руки с гантелью сидя", "photo_5258489470686798123_x.jpg"],
  ["Разведение гантелей лёжа", "photo_5258489470686798124_x.jpg"],
  ["Разгибание гантели над головой", "photo_5258489470686798131_x.jpg"],
  ["Разгибание рук на блоке с канатом", "photo_5258489470686798132_x.jpg"],
  ["Обратные махи гантелями в наклоне", "photo_5258489470686798133_y.jpg"],
  ["Жим гантелей сидя", "photo_5258489470686798134_x.jpg"],
  ["Жим гантелей стоя", "photo_5258489470686798135_x.jpg"],
  ["Фермерская прогулка с гантелями", "photo_5258489470686798136_x.jpg"],
  ["Сгибание гантелей на бицепс сидя", "photo_5258489470686798137_x.jpg"],
].map(([name, filename], index) => ({
  name,
  workout: "A" as const,
  sets: 0,
  reps: "",
  weight: 0,
  rest: 0,
  notes: "",
  image: `/img/${filename}`,
  imageType: "image/jpeg" as const,
  id: `wednesday-${index + 1}`,
})) satisfies Exercise[];
const FRIDAY_EXERCISES = [
  ["Обратные махи гантелями в наклоне", "photo_5258489470686798133_y (1).jpg"],
  ["Сгибание гантелей на бицепс сидя", "photo_5258489470686798137_x (1).jpg"],
  ["Фермерская прогулка с гантелями", "photo_5258489470686798135_x (1).jpg"],
  ["Жим ногами в тренажёре", "photo_5258489470686798129_x.jpg"],
  ["Сведение ног в тренажёре", "photo_5258489470686798128_y.jpg"],
  ["Приседания с гирей у груди", "photo_5258489470686798127_y.jpg"],
  ["Жим ногами: варианты постановки стоп", "photo_5258489470686798126_x.jpg"],
  ["Становая тяга со штангой", "photo_5258489470686798112_x.jpg"],
].map(([name, filename], index) => ({
  name,
  workout: "B" as const,
  sets: 0,
  reps: "",
  weight: 0,
  rest: 0,
  notes: "",
  image: `/img/${filename}`,
  imageType: "image/jpeg" as const,
  id: `friday-${index + 1}`,
})) satisfies Exercise[];
const CURRENT_SEED_VERSION = 3;

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open("forma-fitness", 1);
    request.onupgradeneeded = () => request.result.createObjectStore("app", { keyPath: "id" });
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("Не удалось открыть хранилище."));
  });
}

async function readData(): Promise<AppData> {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const request = db.transaction("app", "readonly").objectStore("app").get("state");
    request.onsuccess = () => {
      db.close();
      const saved = request.result?.data as AppData | undefined;
      const shouldSeed = !saved || (
        !saved.seedVersion &&
        saved.exercises.length === 0
      );
      if (shouldSeed) {
        resolve({
          ...EMPTY_DATA,
          ...saved,
          exercises: [...WEDNESDAY_EXERCISES, ...FRIDAY_EXERCISES],
          seedVersion: CURRENT_SEED_VERSION,
        });
        return;
      }
      const needsFridaySeed = (saved.seedVersion ?? 0) < 2 &&
        !saved.exercises.some((exercise) => exercise.workout === "B");
      const exercises = needsFridaySeed
        ? [...saved.exercises, ...FRIDAY_EXERCISES]
        : saved.exercises;
      resolve({
        ...EMPTY_DATA,
        ...saved,
        exercises: exercises.map((exercise) => exercise.image?.startsWith("/exercises/")
          ? { ...exercise, image: exercise.image.replace("/exercises/", "/img/") }
          : exercise),
        seedVersion: CURRENT_SEED_VERSION,
      });
    };
    request.onerror = () => { db.close(); reject(request.error ?? new Error("Не удалось прочитать данные.")); };
  });
}

async function writeData(data: AppData) {
  const db = await openDatabase();
  await new Promise<void>((resolve, reject) => {
    const transaction = db.transaction("app", "readwrite");
    transaction.objectStore("app").put({ id: "state", data });
    transaction.oncomplete = () => { db.close(); resolve(); };
    transaction.onerror = () => { db.close(); reject(transaction.error ?? new Error("Не удалось сохранить данные.")); };
    transaction.onabort = () => { db.close(); reject(transaction.error ?? new Error("Сохранение отменено.")); };
  });
}

function Icon({ name, size = 19 }: { name: string; size?: number }) {
  const paths: Record<string, ReactNode> = {
    plus: <><path d="M12 5v14M5 12h14" /></>,
    search: <><circle cx="11" cy="11" r="7" /><path d="m20 20-4-4" /></>,
    play: <path d="m8 5 12 7-12 7z" />,
    edit: <><path d="m15 5 4 4M4 20l4-.8L19 8a2.1 2.1 0 0 0-3-3L5 16z" /></>,
    trash: <><path d="M4 7h16M10 11v6M14 11v6M6 7l1 14h10l1-14M9 7V4h6v3" /></>,
    upload: <><path d="M12 16V4m-5 5 5-5 5 5" /><path d="M4 15v5h16v-5" /></>,
    close: <><path d="m18 6-12 12M6 6l12 12" /></>,
    sun: <><circle cx="12" cy="12" r="4" /><path d="M12 2v2m0 16v2M4.93 4.93l1.42 1.42m11.3 11.3 1.42 1.42M2 12h2m16 0h2M4.93 19.07l1.42-1.42m11.3-11.3 1.42-1.42" /></>,
    moon: <path d="M20.9 13A9 9 0 0 1 11 3.1 9 9 0 1 0 20.9 13Z" />,
    download: <><path d="M12 4v12m-5-5 5 5 5-5" /><path d="M4 19h16" /></>,
    check: <path d="m5 12 4 4L19 6" />,
    arrow: <><path d="M5 12h14m-6-6 6 6-6 6" /></>,
    clock: <><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></>,
    image: <><rect x="3" y="3" width="18" height="18" rx="3" /><circle cx="8.5" cy="8.5" r="1.5" /><path d="m21 15-5-5L5 21" /></>,
    pause: <><path d="M9 5v14M15 5v14" /></>,
  };
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{paths[name] ?? paths.check}</svg>;
}

function dateKey(date: Date) {
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60000);
  return local.toISOString().slice(0, 10);
}

function fmtDate(date: Date, options: Intl.DateTimeFormatOptions) {
  return new Intl.DateTimeFormat("ru-RU", options).format(date);
}

function WeightChart({ records, exerciseId }: { records: WorkoutRecord[]; exerciseId: string }) {
  const points = records.flatMap((record) => record.exerciseLogs.filter((log) => log.exerciseId === exerciseId && log.weight > 0).map((log) => ({ date: record.date, weight: log.weight }))).slice(-10);
  if (!points.length) return <div className="chart-empty">История веса появится здесь после первой тренировки.</div>;
  const max = Math.max(...points.map((point) => point.weight));
  const min = Math.min(...points.map((point) => point.weight));
  const spread = Math.max(1, max - min);
  const coords = points.map((point, index) => ({ ...point, x: points.length === 1 ? 50 : 8 + (index / (points.length - 1)) * 84, y: 82 - ((point.weight - min) / spread) * 62 }));
  return <div className="chart-wrap"><svg className="chart" viewBox="0 0 100 100" preserveAspectRatio="none" role="img" aria-label="График рабочих весов">
    {[20, 40, 60, 80].map((y) => <line key={y} x1="5" x2="95" y1={y} y2={y} className="chart-grid" />)}
    {coords.length > 1 && <polyline points={coords.map((point) => `${point.x},${point.y}`).join(" ")} className="chart-line" />}
    {coords.map((point, index) => <circle key={`${point.date}-${index}`} cx={point.x} cy={point.y} r="1.7" className="chart-dot"><title>{point.weight} кг · {point.date}</title></circle>)}
  </svg><div className="chart-values"><span>{fmtDate(new Date(`${points[0].date}T12:00:00`), { day: "numeric", month: "short" })}</span><b>{points[points.length - 1].weight} кг</b><span>{fmtDate(new Date(`${points[points.length - 1].date}T12:00:00`), { day: "numeric", month: "short" })}</span></div></div>;
}

export default function Home() {
  const [data, setData] = useState<AppData>(EMPTY_DATA);
  const [ready, setReady] = useState(false);
  const [storageAvailable, setStorageAvailable] = useState(false);
  const [section, setSection] = useState("overview");
  const [workout, setWorkout] = useState<WorkoutId>("A");
  const [modal, setModal] = useState<"exercise" | "image" | null>(null);
  const [editing, setEditing] = useState<Exercise | null>(null);
  const [photo, setPhoto] = useState<string | undefined>();
  const [photoType, setPhotoType] = useState<string | undefined>();
  const [lightbox, setLightbox] = useState<string | null>(null);
  const [notice, setNotice] = useState("");
  const [selectedProgress, setSelectedProgress] = useState("");
  const [query, setQuery] = useState("");
  const [mode, setMode] = useState(false);
  const [modeIndex, setModeIndex] = useState(0);
  const [checked, setChecked] = useState<Record<string, boolean>>({});
  const [restLeft, setRestLeft] = useState(0);
  const [startedAt, setStartedAt] = useState<number | null>(null);
  const [month, setMonth] = useState(new Date());
  const [installPrompt, setInstallPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isInstalled, setIsInstalled] = useState(false);
  const [syncTokenInput, setSyncTokenInput] = useState("");
  const [syncToken, setSyncToken] = useState("");
  const [syncStatus, setSyncStatus] = useState("Ключ синхронизации не настроен");
  const imageInput = useRef<HTMLInputElement>(null);
  const importInput = useRef<HTMLInputElement>(null);

  const syncTrainingPlan = useCallback(async (exercises: Exercise[], token: string, signal: AbortSignal) => {
    setSyncStatus("Синхронизирую программу…");
    try {
      const response = await fetch("/api/training-plan", {
        method: "PUT",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          exercises: exercises.map(({ name, workout, sets, reps, weight, rest }) => ({
            name, workout, sets, reps, weight, rest,
          })),
        }),
        signal,
      });
      if (!response.ok) throw new Error(`Plan sync returned HTTP ${response.status}`);
      if (!signal.aborted) setSyncStatus("Программа синхронизирована");
    } catch (error) {
      if (signal.aborted) return;
      console.error("Не удалось синхронизировать программу:", error);
      setSyncStatus("Ошибка синхронизации — проверь настройки сервера");
      setNotice("Не удалось синхронизировать программу для email.");
    }
  }, []);

  useEffect(() => {
    let active = true;
    readData().then((saved) => {
      if (!active) return;
      setData({ ...EMPTY_DATA, ...saved });
      setStorageAvailable(true);
      setReady(true);
    }).catch((error: unknown) => {
      console.error("Не удалось загрузить локальные данные:", error);
      if (active) { setNotice("Не удалось прочитать сохранённые данные."); setReady(true); }
    });
    const standaloneQuery = window.matchMedia("(display-mode: standalone)");
    const updateInstallState = () => {
      const appleStandalone = (navigator as Navigator & { standalone?: boolean }).standalone === true;
      setIsInstalled(standaloneQuery.matches || appleStandalone);
    };
    const onInstall = (event: Event) => {
      event.preventDefault();
      setInstallPrompt(event as BeforeInstallPromptEvent);
    };
    const onInstalled = () => {
      setInstallPrompt(null);
      setIsInstalled(true);
      setNotice("Forma установлена и готова к запуску с главного экрана.");
    };
    updateInstallState();
    window.addEventListener("beforeinstallprompt", onInstall);
    window.addEventListener("appinstalled", onInstalled);
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js").catch((error: unknown) => {
        console.error("Не удалось зарегистрировать офлайн-режим:", error);
        setNotice("Не удалось включить офлайн-режим. Проверьте подключение и HTTPS.");
      });
    }
    return () => {
      active = false;
      window.removeEventListener("beforeinstallprompt", onInstall);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);

  useEffect(() => {
    if (!ready || !storageAvailable) return;
    writeData(data).catch((error: unknown) => {
      console.error("Не удалось сохранить локальные данные:", error);
      setNotice("Не удалось сохранить изменения. Проверьте свободное место в браузере.");
    });
  }, [data, ready, storageAvailable]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      try {
        const savedToken = window.localStorage.getItem("forma-training-sync-token");
        if (savedToken) {
          setSyncTokenInput(savedToken);
          setSyncToken(savedToken);
        }
      } catch (error) {
        console.error("Не удалось прочитать ключ синхронизации:", error);
        setSyncStatus("Не удалось прочитать ключ из браузера");
      }
    }, 0);
    return () => window.clearTimeout(timer);
  }, []);

  useEffect(() => {
    if (!ready || !storageAvailable || !syncToken) return;
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      void syncTrainingPlan(data.exercises, syncToken, controller.signal);
    }, 700);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [data.exercises, ready, storageAvailable, syncToken, syncTrainingPlan]);

  useEffect(() => {
    if (!restLeft) return;
    const timer = window.setTimeout(() => setRestLeft((time) => Math.max(0, time - 1)), 1000);
    return () => window.clearTimeout(timer);
  }, [restLeft]);

  useEffect(() => {
    document.documentElement.dataset.theme = data.theme;
  }, [data.theme]);

  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(""), 3800);
    return () => window.clearTimeout(timer);
  }, [notice]);

  const filteredExercises = useMemo(() => data.exercises.filter((exercise) => exercise.name.toLowerCase().includes(query.toLowerCase())), [data.exercises, query]);
  const workoutExercises = data.exercises.filter((exercise) => exercise.workout === workout);
  const weekStart = new Date();
  weekStart.setDate(weekStart.getDate() - ((weekStart.getDay() + 6) % 7));
  weekStart.setHours(0, 0, 0, 0);
  const weekEnd = new Date(weekStart);
  weekEnd.setDate(weekEnd.getDate() + 7);
  const weekRecords = data.records.filter((record) => new Date(`${record.date}T12:00:00`) >= weekStart && new Date(`${record.date}T12:00:00`) < weekEnd);
  const latest = [...data.records].sort((a, b) => b.date.localeCompare(a.date))[0];
  const progressExercise = data.exercises.find((exercise) => exercise.id === selectedProgress) ?? data.exercises[0];
  const monthStart = new Date(month.getFullYear(), month.getMonth(), 1);
  const monthOffset = (monthStart.getDay() + 6) % 7;
  const monthDays = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
  const activityDates = new Set(data.records.map((record) => record.date));

  function showExercise(exercise?: Exercise) {
    setEditing(exercise ?? null);
    setPhoto(exercise?.image);
    setPhotoType(exercise?.imageType);
    setModal("exercise");
  }

  function saveSyncToken() {
    const token = syncTokenInput.trim();
    if (!token) {
      setNotice("Введи TRAINING_SYNC_TOKEN из серверных настроек.");
      return;
    }
    try {
      window.localStorage.setItem("forma-training-sync-token", token);
      setSyncToken(token);
      setSyncStatus("Ключ сохранён, запускаю синхронизацию…");
    } catch (error) {
      console.error("Не удалось сохранить ключ синхронизации:", error);
      setSyncStatus("Не удалось сохранить ключ в браузере");
      setNotice("Браузер не разрешил сохранить ключ синхронизации.");
    }
  }

  function saveExercise(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const item: Exercise = {
      id: editing?.id ?? crypto.randomUUID(),
      name: String(form.get("name")).trim(),
      workout: form.get("workout") === "B" ? "B" : "A",
      sets: Math.min(20, Math.max(1, Number(form.get("sets")) || 1)),
      reps: String(form.get("reps")).trim() || "—",
      weight: Math.max(0, Number(form.get("weight")) || 0),
      rest: Math.min(600, Math.max(0, Number(form.get("rest")) || 0)),
      notes: String(form.get("notes")).trim(),
      image: photo,
      imageType: photoType,
    };
    setData((current) => ({ ...current, exercises: editing ? current.exercises.map((entry) => entry.id === editing.id ? item : entry) : [...current.exercises, item] }));
    setWorkout(item.workout);
    setModal(null);
    setNotice(editing ? "Упражнение обновлено" : "Упражнение добавлено");
  }

  function removeExercise(id: string) {
    if (!window.confirm("Удалить упражнение? Записи в истории останутся.")) return;
    setData((current) => ({ ...current, exercises: current.exercises.filter((exercise) => exercise.id !== id) }));
  }

  function uploadImage(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;
    if (!EXERCISE_TYPES.includes(file.type)) { setNotice("Поддерживаются только JPG, PNG, WEBP и GIF."); event.target.value = ""; return; }
    if (file.size > 12 * 1024 * 1024) { setNotice("Размер файла не должен превышать 12 МБ."); event.target.value = ""; return; }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") { setPhoto(reader.result); setPhotoType(file.type); }
    };
    reader.onerror = () => setNotice("Не удалось прочитать изображение.");
    reader.readAsDataURL(file);
    event.target.value = "";
  }

  function startWorkout(id: WorkoutId) {
    const plannedExercises = data.exercises.filter((exercise) => exercise.workout === id);
    if (!plannedExercises.length) {
      setWorkout(id); setSection("workouts"); setNotice("Добавьте упражнения, чтобы начать тренировку."); return;
    }
    if (plannedExercises.some((exercise) => exercise.sets < 1 || !exercise.reps || exercise.reps === "—")) {
      setWorkout(id); setSection("workouts"); setNotice("Укажите подходы и повторения для упражнений перед стартом."); return;
    }
    setWorkout(id); setModeIndex(0); setChecked({}); setRestLeft(0); setStartedAt(Date.now()); setMode(true);
  }

  function finishWorkout() {
    const exercises = data.exercises.filter((exercise) => exercise.workout === workout);
    const exerciseLogs = exercises.map((exercise) => ({
      exerciseId: exercise.id,
      name: exercise.name,
      weight: exercise.weight,
      setsCompleted: Array.from({ length: exercise.sets }, (_, index) => checked[`${exercise.id}-${index}`]).filter(Boolean).length,
    }));
    const duration = startedAt ? Math.max(1, Math.round((Date.now() - startedAt) / 60000)) : 1;
    setData((current) => ({ ...current, records: [...current.records, { id: crypto.randomUUID(), workout, date: dateKey(new Date()), duration, exerciseLogs }] }));
    setMode(false);
    setNotice("Тренировка сохранена в историю");
    setSection("overview");
  }

  async function installApp() {
    if (isInstalled) return;
    if (!installPrompt) {
      const userAgent = navigator.userAgent;
      const isAppleMobile = /iPhone|iPad|iPod/.test(userAgent) ||
        (/Macintosh/.test(userAgent) && navigator.maxTouchPoints > 1);
      setNotice(isAppleMobile
        ? "В Safari нажми «Поделиться», затем «На экран Домой»."
        : "Открой меню браузера и выбери «Установить Forma» или «Добавить на главный экран».");
      return;
    }
    try {
      await installPrompt.prompt();
      const choice = await installPrompt.userChoice;
      setInstallPrompt(null);
      if (choice.outcome === "accepted") {
        setIsInstalled(true);
        setNotice("Forma добавлена на устройство.");
      }
    } catch (error) {
      console.error("Не удалось установить приложение:", error);
      setNotice("Не удалось установить приложение. Попробуйте через меню браузера.");
    }
  }

  function exportBackup() {
    const blob = new Blob([JSON.stringify({ version: 1, exportedAt: new Date().toISOString(), data }, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url; link.download = `forma-backup-${dateKey(new Date())}.json`; link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    setNotice("Резервная копия скачана");
  }

  function importBackup(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result));
        const imported = parsed.data ?? parsed;
        if (!Array.isArray(imported.exercises) || !Array.isArray(imported.records)) throw new Error("Формат резервной копии не распознан.");
        if (window.confirm("Заменить текущие данные резервной копией?")) {
          setData({ exercises: imported.exercises, records: imported.records, theme: imported.theme === "light" ? "light" : "dark", seedVersion: CURRENT_SEED_VERSION });
          setNotice("Данные успешно импортированы");
        }
      } catch (error) {
        console.error("Ошибка импорта:", error);
        setNotice("Не удалось импортировать файл. Выберите резервную копию Forma.");
      }
    };
    reader.onerror = () => setNotice("Не удалось прочитать файл.");
    reader.readAsText(file);
    event.target.value = "";
  }

  function renderExerciseCard(exercise: Exercise) {
    const image = exercise.image;
    return <article className="exercise-card" key={exercise.id}>
      <div className="exercise-visual">
        {image ? <button type="button" className="image-preview" aria-label={`Открыть изображение: ${exercise.name}`} onClick={() => setLightbox(image)}><img src={image} alt={exercise.name} /><span className="zoom-hint">Открыть</span></button> : <div className="media-placeholder"><Icon name="image" size={27} /><span>ДОБАВЬТЕ СВОЁ ФОТО</span><button type="button" className="upload-link" onClick={() => { setEditing(exercise); setPhoto(undefined); setPhotoType(undefined); setModal("image"); }}>Загрузить фото или GIF</button></div>}
      </div>
      <div className="exercise-body">
        <div className="card-title-row"><h3>{exercise.name}</h3><span className="tag">{exercise.workout === "A" ? "СР · A" : "ПТ · B"}</span></div>
        <p className="exercise-notes">{exercise.notes || "Добавьте описание техники, чтобы оно всегда было под рукой."}</p>
        <div className="exercise-stats"><span><strong>{exercise.sets || "—"}</strong> подхода</span><span><strong>{exercise.reps || "—"}</strong> повт.</span><span><strong>{exercise.weight || "—"}</strong> кг</span><span><strong>{exercise.rest || "—"}</strong> сек отдых</span></div>
        <div className="card-actions"><button type="button" className="text-button" onClick={() => showExercise(exercise)}><Icon name="edit" size={15} /> Изменить</button><button type="button" className="icon-button subtle-danger" aria-label="Удалить упражнение" onClick={() => removeExercise(exercise.id)}><Icon name="trash" size={16} /></button></div>
      </div>
    </article>;
  }

  return <main className="app-shell">
    <aside className="sidebar">
      <a className="brand" href="#" onClick={(event) => { event.preventDefault(); setSection("overview"); }}><span className="brand-mark">f.</span><span>forma<span className="brand-dot">.</span></span></a>
      <div className="side-label">РАБОЧЕЕ ПРОСТРАНСТВО</div>
      <nav className="nav-list" aria-label="Основная навигация">{NAV_ITEMS.map(([id, label, glyph]) => <button key={id} type="button" className={`nav-item ${section === id ? "active" : ""}`} onClick={() => setSection(id)}><span className="nav-glyph">{glyph}</span><span>{label}</span>{id === "workouts" && <span className="nav-count">{data.exercises.length}</span>}</button>)}</nav>
      <div className="sidebar-bottom">
        <div className="side-week"><div className="side-week-head"><span>ЭТА НЕДЕЛЯ</span><span className="live-dot" /></div><div className="side-week-number">{weekRecords.length}<span> / 2</span></div><div className="mini-progress"><i style={{ width: `${Math.min(100, weekRecords.length / 2 * 100)}%` }} /></div><small>{weekRecords.length >= 2 ? "План выполнен" : "Продолжайте в своём ритме"}</small></div>
        <div className="profile"><div className="avatar">M</div><div><strong>Мой профиль</strong><small>Personal space</small></div><span className="profile-menu">···</span></div>
      </div>
    </aside>

    <section className="main-column">
      <header className="topbar"><div className="breadcrumb">ТВОЁ ПРОСТРАНСТВО <span>/</span> <b>{NAV_ITEMS.find(([id]) => id === section)?.[1].toUpperCase()}</b></div><div className="top-actions"><span className={`saved-indicator ${ready && !storageAvailable ? "unavailable" : ""}`}><i /> {storageAvailable ? "ДАННЫЕ НА УСТРОЙСТВЕ" : ready ? "ХРАНИЛИЩЕ НЕДОСТУПНО" : "ЗАГРУЗКА ДАННЫХ"}</span><button className="icon-button theme-toggle" type="button" aria-label="Сменить тему" onClick={() => setData((current) => ({ ...current, theme: current.theme === "dark" ? "light" : "dark" }))}><Icon name={data.theme === "dark" ? "sun" : "moon"} /></button></div></header>

      <div className="page-content">
        {section === "overview" && <section className="page-section">
          <div className="welcome-row"><div><div className="eyebrow">{fmtDate(new Date(), { weekday: "long", day: "numeric", month: "long" }).toUpperCase()}</div><h1>Твоё движение.<br /><span>Твой ритм.</span></h1><p className="page-subtitle">Маленький шаг сегодня — большая сила завтра.</p></div><button className="primary-button" onClick={() => startWorkout("A")}><Icon name="play" size={16} /> Начать тренировку</button></div>
          <div className="stat-grid">
            <div className="stat-card"><div className="stat-top"><span>ТРЕНИРОВКИ ЗА НЕДЕЛЮ</span><span className="stat-icon green">↗</span></div><div className="stat-number">{weekRecords.length}<small> / 2</small></div><div className="stat-foot"><span className="positive">+{weekRecords.length}</span> в этом ритме</div></div>
            <div className="stat-card"><div className="stat-top"><span>ВСЕГО ТРЕНИРОВОК</span><span className="stat-icon blue">◷</span></div><div className="stat-number">{data.records.length}<small> сессий</small></div><div className="stat-foot">Ты уже на своём пути</div></div>
            <div className="stat-card"><div className="stat-top"><span>УПРАЖНЕНИЙ В ПРОГРАММЕ</span><span className="stat-icon orange">✳</span></div><div className="stat-number">{data.exercises.length}<small> упражнений</small></div><div className="stat-foot">Программа растёт вместе с тобой</div></div>
          </div>
          <div className="dashboard-grid">
            <section className="panel week-panel"><div className="panel-heading"><div><div className="eyebrow">ТВОЙ ГРАФИК</div><h2>Неделя в движении</h2></div><button className="subtle-link" onClick={() => setSection("calendar")}>Весь календарь <Icon name="arrow" size={14} /></button></div><div className="week-strip">{DAYS.map((day, index) => { const date = new Date(weekStart); date.setDate(date.getDate() + index); const key = dateKey(date); const isWorkout = index === 2 || index === 4; const record = data.records.some((entry) => entry.date === key); const isToday = key === dateKey(new Date()); return <button className={`week-day ${isToday ? "today" : ""} ${record ? "completed" : ""}`} key={day} onClick={() => isWorkout && startWorkout(index === 2 ? "A" : "B")}><span className="week-day-name">{day}</span><span className="week-day-date">{date.getDate()}</span><span className={`week-day-dot ${record ? "done" : isWorkout ? "planned" : ""}`}>{record ? <Icon name="check" size={11} /> : null}</span><small>{record ? "Готово" : isWorkout ? `Workout ${index === 2 ? "A" : "B"}` : "Восстановление"}</small></button>; })}</div><div className="week-legend"><span><i className="legend-green" /> Тренировка</span><span><i className="legend-gray" /> Восстановление</span></div></section>
            <section className="panel last-panel"><div className="panel-heading"><div><div className="eyebrow">ТВОЙ ПРОГРЕСС</div><h2>Последняя сессия</h2></div><span className="live-dot" /></div>{latest ? <div className="last-content"><div className="last-badge">{latest.workout}</div><div><strong>Workout {latest.workout}</strong><p>{fmtDate(new Date(`${latest.date}T12:00:00`), { day: "numeric", month: "long" })} · {latest.duration} мин</p></div></div> : <div className="empty-last"><div className="empty-orbit">◷</div><p>Здесь появится твоя первая<br />завершённая тренировка.</p><button className="text-button" onClick={() => setSection("workouts")}>Собрать план <Icon name="arrow" size={14} /></button></div>}<div className="program-progress"><div><span>НЕДЕЛЬНАЯ ЦЕЛЬ</span><strong>{Math.min(100, Math.round(weekRecords.length / 2 * 100))}%</strong></div><div className="progress-track"><i style={{ width: `${Math.min(100, weekRecords.length / 2 * 100)}%` }} /></div><small>{weekRecords.length} из 2 тренировок</small></div></section>
          </div>
          <div className="section-title-row"><div><div className="eyebrow">ТВОЙ ПЛАН</div><h2>Встретимся на тренировке</h2></div><button className="subtle-link" onClick={() => setSection("workouts")}>Настроить программу <Icon name="arrow" size={14} /></button></div>
          <div className="workout-tiles">{(["A", "B"] as WorkoutId[]).map((id) => <article className={`workout-tile tile-${id.toLowerCase()}`} key={id}><div className="tile-orbit">{id}</div><div className="tile-content"><div className="eyebrow">{id === "A" ? "СРЕДА" : "ПЯТНИЦА"} <span>·</span> WORKOUT {id}</div><h3>{id === "A" ? "Сила в движении." : "Твой второй шаг."}</h3><p>{data.exercises.filter((exercise) => exercise.workout === id).length ? `${data.exercises.filter((exercise) => exercise.workout === id).length} упражнений · в твоём темпе` : "Собери свою тренировку, когда будешь готов."}</p><button className="tile-button" onClick={() => startWorkout(id)}><Icon name="play" size={14} /> Начать сессию</button></div><button className="tile-edit" aria-label={`Редактировать Workout ${id}`} onClick={() => { setWorkout(id); setSection("workouts"); }}><Icon name="arrow" size={16} /></button></article>)}</div>
        </section>}

        {section === "workouts" && <section className="page-section"><div className="page-heading-row"><div><div className="eyebrow">ПЛАН ТРЕНИРОВОК</div><h1>Тренировки</h1><p className="page-subtitle">Твой ритм. Твои правила. Начни с одного упражнения.</p></div><button className="primary-button" onClick={() => showExercise()}><Icon name="plus" size={17} /> Добавить упражнение</button></div><div className="workout-tabs"><button className={workout === "A" ? "selected" : ""} onClick={() => setWorkout("A")}><span>СРЕДА</span>Workout A<small>{data.exercises.filter((exercise) => exercise.workout === "A").length} упражнений</small></button><button className={workout === "B" ? "selected" : ""} onClick={() => setWorkout("B")}><span>ПЯТНИЦА</span>Workout B<small>{data.exercises.filter((exercise) => exercise.workout === "B").length} упражнений</small></button><button className="start-tab" onClick={() => startWorkout(workout)}><Icon name="play" size={15} /> Начать Workout {workout}</button></div>{workoutExercises.length ? <div className="exercise-grid">{workoutExercises.map(renderExerciseCard)}</div> : <div className="empty-state"><div className="empty-orbit">＋</div><h2>Пока здесь свободно</h2><p>Добавь свои упражнения — без шаблонных списков и случайных весов.<br />Ты сам решаешь, как выглядит твоя тренировка.</p><button className="primary-button" onClick={() => showExercise()}><Icon name="plus" size={17} /> Добавить первое упражнение</button></div>}</section>}

        {section === "library" && <section className="page-section"><div className="page-heading-row"><div><div className="eyebrow">ТВОЯ КОЛЛЕКЦИЯ</div><h1>Библиотека</h1><p className="page-subtitle">Все упражнения и твои личные подсказки к технике.</p></div><button className="primary-button" onClick={() => showExercise()}><Icon name="plus" size={17} /> Новое упражнение</button></div><div className="library-toolbar"><div className="search-field"><Icon name="search" size={17} /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Найти упражнение" /></div><span>{filteredExercises.length} {filteredExercises.length === 1 ? "упражнение" : "упражнений"}</span></div>{filteredExercises.length ? <div className="exercise-grid">{filteredExercises.map(renderExerciseCard)}</div> : <div className="empty-state compact-empty"><div className="empty-orbit"><Icon name="image" size={24} /></div><h2>{query ? "Ничего не найдено" : "Твоя библиотека начинается здесь"}</h2><p>{query ? "Попробуй изменить запрос." : "Добавь упражнение и загрузи собственное фото или GIF."}</p><button className="primary-button" onClick={() => showExercise()}><Icon name="plus" size={17} /> Создать упражнение</button></div>}</section>}

        {section === "progress" && <section className="page-section"><div className="page-heading-row"><div><div className="eyebrow">МЕТРИКИ И ДИНАМИКА</div><h1>Прогресс</h1><p className="page-subtitle">Факты и маленькие победы, которые складываются в результат.</p></div></div><div className="progress-overview"><div className="progress-metric"><span>ЗАВЕРШЕНО СЕССИЙ</span><strong>{data.records.length}</strong><small>тренировок в истории</small></div><div className="progress-metric"><span>ЭТА НЕДЕЛЯ</span><strong>{weekRecords.length}<em> / 2</em></strong><small>тренировок из плана</small></div><div className="progress-metric"><span>ПРОГРАММА</span><strong>{data.exercises.length}</strong><small>личных упражнений</small></div></div><div className="panel chart-panel"><div className="panel-heading"><div><div className="eyebrow">ИСТОРИЯ РАБОЧЕГО ВЕСА</div><h2>Становишься сильнее</h2></div><select value={progressExercise?.id ?? ""} onChange={(event) => setSelectedProgress(event.target.value)} aria-label="Выбрать упражнение"><option value="">Выбери упражнение</option>{data.exercises.map((exercise) => <option value={exercise.id} key={exercise.id}>{exercise.name}</option>)}</select></div>{progressExercise ? <WeightChart records={data.records} exerciseId={progressExercise.id} /> : <div className="chart-empty">Добавь упражнение и сохраняй тренировки, чтобы увидеть динамику веса.</div>}</div><div className="section-title-row history-title"><div><div className="eyebrow">ТВОЙ ПУТЬ</div><h2>История тренировок</h2></div></div>{data.records.length ? <div className="history-list">{[...data.records].sort((a, b) => b.date.localeCompare(a.date)).map((record) => <div className="history-row" key={record.id}><div className="history-badge">{record.workout}</div><div className="history-info"><strong>Workout {record.workout}</strong><span>{fmtDate(new Date(`${record.date}T12:00:00`), { weekday: "long", day: "numeric", month: "long", year: "numeric" })}</span></div><div className="history-meta">{record.exerciseLogs.length} упражнений <span>·</span> {record.duration} мин</div><Icon name="check" size={17} /></div>)}</div> : <div className="empty-state compact-empty"><div className="empty-orbit">◷</div><h2>История ещё впереди</h2><p>Закончи тренировку, и она появится здесь.</p><button className="text-button" onClick={() => setSection("workouts")}>Перейти к плану <Icon name="arrow" size={14} /></button></div>}</section>}

        {section === "calendar" && <section className="page-section"><div className="page-heading-row"><div><div className="eyebrow">ПЛАН И АКТИВНОСТЬ</div><h1>Календарь</h1><p className="page-subtitle">Среда — Workout A. Пятница — Workout B. Остальное — восстановление.</p></div></div><section className="panel calendar-panel"><div className="calendar-head"><button className="icon-button" aria-label="Предыдущий месяц" onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() - 1, 1))}>‹</button><h2>{fmtDate(month, { month: "long", year: "numeric" })}</h2><button className="icon-button" aria-label="Следующий месяц" onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() + 1, 1))}>›</button></div><div className="calendar-grid">{DAYS.map((day) => <div className="calendar-weekday" key={day}>{day}</div>)}{Array.from({ length: monthOffset }, (_, index) => <div className="calendar-cell blank" key={`blank-${index}`} />)}{Array.from({ length: monthDays }, (_, index) => { const day = index + 1; const date = new Date(month.getFullYear(), month.getMonth(), day); const key = dateKey(date); const weekday = (date.getDay() + 6) % 7; const plan = weekday === 2 ? "A" : weekday === 4 ? "B" : ""; const done = activityDates.has(key); return <button key={day} className={`calendar-cell ${key === dateKey(new Date()) ? "today" : ""} ${done ? "done" : ""}`} onClick={() => plan && startWorkout(plan as WorkoutId)}><span>{day}</span>{plan && <i className={done ? "calendar-done" : ""}>{done ? "✓" : plan}</i>}</button>; })}</div><div className="calendar-legend"><span><i className="legend-green" /> Выполнено</span><span><i className="legend-outline" /> Запланировано</span></div></section><div className="calendar-note"><span className="live-dot" /><p>Восстановление — часть плана. В дни без тренировок дай телу время стать сильнее.</p></div></section>}

        {section === "settings" && <section className="page-section">
          <div className="page-heading-row"><div><div className="eyebrow">ТВОЁ ПРИЛОЖЕНИЕ</div><h1>Настройки</h1><p className="page-subtitle">Настрой Forma под себя. Данные остаются локальными, пока не включена синхронизация.</p></div></div>
          <div className="settings-stack">
            <div className="settings-card email-settings">
              <div className="settings-icon green">✉</div>
              <div className="settings-copy">
                <strong>Письма с планом тренировок</strong>
                <span>Workout A по средам и Workout B по пятницам, в 13:00 по Москве. Для автоматической отправки настрой Vercel, Supabase и Resend.</span>
                <label className="sync-token-field">Ключ синхронизации<input type="password" autoComplete="off" value={syncTokenInput} onChange={(event) => setSyncTokenInput(event.target.value)} placeholder="TRAINING_SYNC_TOKEN" /></label>
                <small className="sync-hint">Ключ сохраняется в этом браузере для последующей синхронизации.</small>
                <small className="sync-status" aria-live="polite">{syncStatus}</small>
              </div>
              <button className="secondary-button" type="button" onClick={saveSyncToken}>Сохранить ключ</button>
            </div>
            <div className="settings-card"><div className="settings-icon green"><Icon name={data.theme === "dark" ? "sun" : "moon"} /></div><div className="settings-copy"><strong>Внешний вид</strong><span>{data.theme === "dark" ? "Тёмная тема — спокойный контраст." : "Светлая тема — чистое пространство."}</span></div><button className="secondary-button" onClick={() => setData((current) => ({ ...current, theme: current.theme === "dark" ? "light" : "dark" }))}>{data.theme === "dark" ? "Светлая тема" : "Тёмная тема"}</button></div>
            <div className="settings-card"><div className="settings-icon blue"><Icon name="download" /></div><div className="settings-copy"><strong>Резервная копия</strong><span>Экспортируй тренировки, прогресс и изображения в JSON.</span></div><button className="secondary-button" onClick={exportBackup}>Экспортировать</button></div>
            <div className="settings-card"><div className="settings-icon orange"><Icon name="upload" /></div><div className="settings-copy"><strong>Восстановить данные</strong><span>Импорт заменит данные на содержимое резервной копии.</span></div><button className="secondary-button" onClick={() => importInput.current?.click()}>Импортировать</button></div>
            <div className="settings-card"><div className="settings-icon purple">↗</div><div className="settings-copy"><strong>{isInstalled ? "Forma установлена" : "Установить Forma"}</strong><span>{isInstalled ? "Открывай приложение с домашнего экрана или из списка приложений." : "Нажми «Установить». На iPhone/iPad: Safari → «Поделиться» → «На экран Домой». Если кнопка недоступна, открой меню браузера и выбери установку приложения."}</span></div><button className="secondary-button" onClick={installApp} disabled={isInstalled}>{isInstalled ? "Установлено" : "Установить"}</button></div>
            <div className="privacy-note"><span className="live-dot" /><span>При включённой синхронизации состав упражнений и их параметры передаются в Supabase, чтобы сервер мог отправлять письма через Resend.</span></div>
          </div>
        </section>}
      </div>
      <footer className="footer"><span>FORMA<span className="brand-dot">.</span> · ТВОЙ ЛИЧНЫЙ РИТМ</span><span>Создано для движения</span></footer>
    </section>

    <input ref={importInput} type="file" accept="application/json,.json" hidden onChange={importBackup} />

    {modal === "exercise" && <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setModal(null); }}><form className="modal-card" onSubmit={saveExercise}><div className="modal-heading"><div><div className="eyebrow">{editing ? "ОТРЕДАКТИРУЙ ПОД СЕБЯ" : "СОЗДАЙ СВОЁ"}</div><h2>{editing ? "Упражнение" : "Новое упражнение"}</h2></div><button className="icon-button" type="button" aria-label="Закрыть" onClick={() => setModal(null)}><Icon name="close" /></button></div><label className="field-label">Название упражнения<input name="name" required maxLength={70} defaultValue={editing?.name ?? ""} placeholder="Например, приседания" autoFocus /></label><div className="form-grid"><label className="field-label">Тренировка<select name="workout" defaultValue={editing?.workout ?? workout}><option value="A">Workout A · Среда</option><option value="B">Workout B · Пятница</option></select></label><label className="field-label">Подходы<input name="sets" type="number" min="1" max="20" required defaultValue={editing?.sets || ""} /></label><label className="field-label">Повторения<input name="reps" required defaultValue={editing?.reps ?? ""} placeholder="Например, 8–12" /></label><label className="field-label">Рабочий вес · кг<input name="weight" type="number" min="0" step="0.5" defaultValue={editing?.weight ?? 0} /></label><label className="field-label">Отдых · секунды<input name="rest" type="number" min="0" max="600" defaultValue={editing?.rest || ""} /></label></div><label className="field-label">Техника и комментарии<textarea name="notes" rows={3} maxLength={500} defaultValue={editing?.notes ?? ""} placeholder="Твои подсказки к технике, заметки о самочувствии..." /></label><div className="image-upload-row">{photo ? <><img src={photo} alt="Предпросмотр упражнения" /><span>{photoType === "image/gif" ? "GIF анимация включена" : "Фото добавлено"}</span><button type="button" className="secondary-button" onClick={() => imageInput.current?.click()}>Заменить</button><button type="button" className="text-button danger-text" onClick={() => { setPhoto(undefined); setPhotoType(undefined); }}>Удалить</button></> : <><div className="upload-preview"><Icon name="image" /></div><div><strong>Фото или GIF</strong><small>JPG · PNG · WEBP · GIF · до 12 МБ</small></div><button type="button" className="secondary-button" onClick={() => imageInput.current?.click()}>Загрузить</button></>}</div><input ref={imageInput} type="file" accept="image/jpeg,image/png,image/webp,image/gif" hidden onChange={uploadImage} /><div className="modal-actions"><button type="button" className="secondary-button" onClick={() => setModal(null)}>Отмена</button><button type="submit" className="primary-button"><Icon name="check" size={16} /> Сохранить</button></div></form></div>}

    {modal === "image" && editing && <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setModal(null); }}><div className="modal-card image-modal"><div className="modal-heading"><div><div className="eyebrow">ИЗОБРАЖЕНИЕ УПРАЖНЕНИЯ</div><h2>{editing.name}</h2></div><button className="icon-button" type="button" aria-label="Закрыть" onClick={() => setModal(null)}><Icon name="close" /></button></div><div className="image-dropzone">{photo ? <img src={photo} alt={editing.name} /> : <div className="media-placeholder"><Icon name="image" size={32} /><span>ТВОЁ ФОТО ИЛИ GIF</span></div>}</div><div className="modal-actions"><button type="button" className="secondary-button" onClick={() => { setPhoto(undefined); setPhotoType(undefined); setData((current) => ({ ...current, exercises: current.exercises.map((item) => item.id === editing.id ? { ...item, image: undefined, imageType: undefined } : item) })); setModal(null); }}>Удалить</button><button type="button" className="primary-button" onClick={() => imageInput.current?.click()}><Icon name="upload" size={15} /> Заменить</button></div><input ref={imageInput} type="file" accept="image/jpeg,image/png,image/webp,image/gif" hidden onChange={(event) => { uploadImage(event); }} />{photo && <button className="save-image-button" onClick={() => { setData((current) => ({ ...current, exercises: current.exercises.map((item) => item.id === editing.id ? { ...item, image: photo, imageType: photoType } : item) })); setModal(null); setNotice("Изображение обновлено"); }}>Сохранить изображение</button>}</div></div>}

    {lightbox && <div className="lightbox" onClick={() => setLightbox(null)}><button type="button" aria-label="Закрыть изображение"><Icon name="close" size={23} /></button><img src={lightbox} alt="Упражнение в полном размере" /></div>}

    {mode && (() => { const exercises = data.exercises.filter((exercise) => exercise.workout === workout); const exercise = exercises[Math.min(modeIndex, exercises.length - 1)]; const completeCount = exercises.reduce((sum, item) => sum + Array.from({ length: item.sets }, (_, index) => checked[`${item.id}-${index}`] ? 1 : 0).filter(Boolean).length, 0); const totalSets = exercises.reduce((sum, item) => sum + item.sets, 0); const allDone = completeCount === totalSets; return <div className="mode-screen"><div className="mode-top"><a className="brand" href="#" onClick={(event) => { event.preventDefault(); setMode(false); }}><span className="brand-mark">f.</span><span>forma<span className="brand-dot">.</span></span></a><span className="mode-label">WORKOUT {workout} <i /> СРЕДА · ПЯТНИЦА</span><button className="icon-button" aria-label="Завершить тренировку" onClick={() => { if (window.confirm("Сохранить тренировку и выйти?")) finishWorkout(); }}><Icon name="close" /></button></div><div className="mode-content"><div className="mode-progress-label"><span>ТВОЯ СЕССИЯ</span><span>{completeCount} / {totalSets} ПОДХОДОВ</span></div><div className="mode-progress-track"><i style={{ width: `${totalSets ? completeCount / totalSets * 100 : 0}%` }} /></div>{exercise && <><div className="mode-counter">УПРАЖНЕНИЕ {modeIndex + 1} <span>/ {exercises.length}</span></div><div className="mode-visual">{exercise.image ? <img src={exercise.image} alt={exercise.name} /> : <div className="media-placeholder"><Icon name="image" size={40} /><span>ДОБАВЬ СВОЁ ФОТО</span></div>}</div><div className="mode-exercise-heading"><div><h1>{exercise.name}</h1><p>{exercise.notes || "Двигайся спокойно и в своём темпе."}</p></div><div className="mode-prescription"><strong>{exercise.sets} × {exercise.reps}</strong><span>{exercise.weight > 0 ? `${exercise.weight} кг` : "СВОЙ ВЕС"}</span></div></div><div className="set-list">{Array.from({ length: exercise.sets }, (_, index) => { const key = `${exercise.id}-${index}`; return <button key={key} className={`set-row ${checked[key] ? "set-checked" : ""}`} onClick={() => { setChecked((current) => ({ ...current, [key]: !current[key] })); if (!checked[key] && index < exercise.sets - 1) setRestLeft(exercise.rest); }}><span className="set-number">{String(index + 1).padStart(2, "0")}</span><span><strong>Подход {index + 1}</strong><small>{exercise.reps} повторений · {exercise.weight > 0 ? `${exercise.weight} кг` : "без веса"}</small></span><i className="set-check">{checked[key] && <Icon name="check" size={17} />}</i></button>; })}</div>{restLeft > 0 && <div className="rest-timer"><span><Icon name="clock" size={17} /> ВРЕМЯ ОТДЫХА</span><strong>{String(Math.floor(restLeft / 60)).padStart(2, "0")}:{String(restLeft % 60).padStart(2, "0")}</strong><button className="text-button" onClick={() => setRestLeft(0)}>Пропустить</button></div>}<div className="mode-actions">{modeIndex > 0 && <button className="secondary-button" onClick={() => { setModeIndex((index) => index - 1); setRestLeft(0); }}>Назад</button>}<button className="primary-button mode-next" onClick={() => { setRestLeft(0); if (modeIndex < exercises.length - 1) setModeIndex((index) => index + 1); else if (allDone) finishWorkout(); else setNotice("Отметь выполненные подходы перед завершением."); }}>{modeIndex < exercises.length - 1 ? <>Следующее упражнение <Icon name="arrow" size={16} /></> : <>Завершить тренировку <Icon name="check" size={16} /></>}</button></div></>}</div></div>; })()}
    {notice && <div role="status" className="toast"><span className="toast-mark"><Icon name="check" size={15} /></span>{notice}<button onClick={() => setNotice("")} aria-label="Закрыть уведомление"><Icon name="close" size={15} /></button></div>}
  </main>;
}
