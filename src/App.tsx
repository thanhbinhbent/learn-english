import { useEffect, useMemo, useRef, useState } from "react";
import type { FormEvent } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Progress } from "@/components/ui/progress";
import { VOCABULARY, type VocabularyItem } from "@/data/vocabulary";

const DAILY_WORD_COUNT = 10;
const STORAGE_KEY = "learn-english-progress-v1";

type DayProgress = {
  date: string;
  dateString: string;
  wordIds: number[];
  solvedWordIds: number[];
  completedAt: string | null;
  completedAtDateString: string | null;
};

type LearningState = {
  learnedWordIds: number[];
  dayProgress: Record<string, DayProgress>;
};

type ReviewSession = {
  title: string;
  source: "day" | "learned-random";
  sourceDate?: string;
  wordIds: number[];
  solvedWordIds: number[];
};

const EMPTY_STATE: LearningState = {
  learnedWordIds: [],
  dayProgress: {},
};

function getDateKey(date: Date) {
  const year = date.getFullYear();
  const month = `${date.getMonth() + 1}`.padStart(2, "0");
  const day = `${date.getDate()}`.padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function getOffsetString(date: Date) {
  const offsetInMinutes = -date.getTimezoneOffset();
  const sign = offsetInMinutes >= 0 ? "+" : "-";
  const absolute = Math.abs(offsetInMinutes);
  const hours = `${Math.floor(absolute / 60)}`.padStart(2, "0");
  const minutes = `${absolute % 60}`.padStart(2, "0");
  return `GMT${sign}${hours}:${minutes}`;
}

function toDateStringWithTimezone(date: Date) {
  const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const year = date.getFullYear();
  const month = `${date.getMonth() + 1}`.padStart(2, "0");
  const day = `${date.getDate()}`.padStart(2, "0");
  const hour = `${date.getHours()}`.padStart(2, "0");
  const minute = `${date.getMinutes()}`.padStart(2, "0");
  const second = `${date.getSeconds()}`.padStart(2, "0");
  return `${year}-${month}-${day} ${hour}:${minute}:${second} ${getOffsetString(
    date,
  )} (${timezone})`;
}

function normalizeAnswer(value: string) {
  return value.trim().toLowerCase().replace(/\s+/g, " ");
}

function shuffle<T>(items: T[]) {
  const copied = [...items];
  for (let index = copied.length - 1; index > 0; index -= 1) {
    const randomIndex = Math.floor(Math.random() * (index + 1));
    [copied[index], copied[randomIndex]] = [copied[randomIndex], copied[index]];
  }
  return copied;
}

function getWordById(id: number) {
  return VOCABULARY.find((word) => word.id === id);
}

function pickDailyWordIds(learnedWordIds: number[]) {
  const learnedSet = new Set(learnedWordIds);
  const unlearned = VOCABULARY.filter((word) => !learnedSet.has(word.id));
  return shuffle(unlearned)
    .slice(0, DAILY_WORD_COUNT)
    .map((word) => word.id);
}

function pickRandomLearnedWordIds(learnedWordIds: number[]) {
  return shuffle([...learnedWordIds]).slice(0, DAILY_WORD_COUNT);
}

function createDayProgress(now: Date, learnedWordIds: number[]): DayProgress {
  return {
    date: getDateKey(now),
    dateString: toDateStringWithTimezone(now),
    wordIds: pickDailyWordIds(learnedWordIds),
    solvedWordIds: [],
    completedAt: null,
    completedAtDateString: null,
  };
}

function loadState() {
  const raw = localStorage.getItem(STORAGE_KEY);
  if (!raw) {
    return EMPTY_STATE;
  }

  try {
    const parsed = JSON.parse(raw) as LearningState;
    const nextDayProgress: Record<string, DayProgress> = {};

    Object.entries(parsed.dayProgress ?? {}).forEach(([key, value]) => {
      const fallbackDate = new Date(`${key}T00:00:00`);
      nextDayProgress[key] = {
        ...value,
        date: value.date ?? key,
        dateString: value.dateString ?? toDateStringWithTimezone(fallbackDate),
        completedAt: value.completedAt ?? null,
        completedAtDateString:
          value.completedAtDateString ??
          (value.completedAt
            ? toDateStringWithTimezone(new Date(value.completedAt))
            : null),
      };
    });

    return {
      learnedWordIds: parsed.learnedWordIds ?? [],
      dayProgress: nextDayProgress,
    };
  } catch {
    return EMPTY_STATE;
  }
}

function App() {
  const [today, setToday] = useState(() => getDateKey(new Date()));
  const todayRef = useRef(today);
  const [state, setState] = useState<LearningState>(() => {
    const loaded = loadState();
    if (loaded.dayProgress[today]) {
      return loaded;
    }

    return {
      ...loaded,
      dayProgress: {
        ...loaded.dayProgress,
        [today]: createDayProgress(new Date(), loaded.learnedWordIds),
      },
    };
  });

  const [inputAnswer, setInputAnswer] = useState("");
  const [feedback, setFeedback] = useState<string | null>(null);
  const [dailyQuizStarted, setDailyQuizStarted] = useState(false);
  const [dailyQuizOrder, setDailyQuizOrder] = useState<number[]>([]);
  const [reviewSession, setReviewSession] = useState<ReviewSession | null>(
    null,
  );

  useEffect(() => {
    const timer = window.setInterval(() => {
      const currentDate = new Date();
      const nextToday = getDateKey(currentDate);

      if (nextToday === todayRef.current) {
        return;
      }

      todayRef.current = nextToday;
      setToday(nextToday);
      setState((prevState) => {
        if (prevState.dayProgress[nextToday]) {
          return prevState;
        }

        const nextState: LearningState = {
          ...prevState,
          dayProgress: {
            ...prevState.dayProgress,
            [nextToday]: createDayProgress(
              currentDate,
              prevState.learnedWordIds,
            ),
          },
        };

        localStorage.setItem(STORAGE_KEY, JSON.stringify(nextState));
        return nextState;
      });

      setDailyQuizStarted(false);
      setDailyQuizOrder([]);
      setInputAnswer("");
      setFeedback(null);
      setReviewSession(null);
    }, 30000);

    return () => {
      window.clearInterval(timer);
    };
  }, []);

  const todayProgress = state.dayProgress[today];
  const isTodayCompleted = Boolean(todayProgress?.completedAt);

  const completedDays = useMemo(
    () =>
      Object.values(state.dayProgress)
        .filter((day) => day.completedAt)
        .sort((left, right) => right.date.localeCompare(left.date)),
    [state.dayProgress],
  );

  const canPracticeLearnedWords = state.learnedWordIds.length > 0;

  const activeWordIds = reviewSession
    ? reviewSession.wordIds
    : dailyQuizOrder.length > 0
      ? dailyQuizOrder
      : todayProgress.wordIds;
  const activeSolvedIds = reviewSession
    ? reviewSession.solvedWordIds
    : todayProgress.solvedWordIds;
  const activeWords = activeWordIds
    .map((id) => getWordById(id))
    .filter((word): word is VocabularyItem => Boolean(word));

  const currentWord = activeWords.find(
    (word) => !activeSolvedIds.includes(word.id),
  );
  const doneCount = activeSolvedIds.length;
  const totalCount = activeWordIds.length;
  const progressPercent = totalCount === 0 ? 0 : (doneCount / totalCount) * 100;
  const learnedPercent =
    (state.learnedWordIds.length / VOCABULARY.length) * 100;

  const persistState = (nextState: LearningState) => {
    setState(nextState);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(nextState));
  };

  const finishTodayIfNeeded = (
    nextProgress: DayProgress,
    nextState: LearningState,
  ) => {
    if (nextProgress.solvedWordIds.length < nextProgress.wordIds.length) {
      return nextState;
    }

    const learnedSet = new Set(nextState.learnedWordIds);
    nextProgress.wordIds.forEach((id) => learnedSet.add(id));

    return {
      ...nextState,
      learnedWordIds: Array.from(learnedSet),
      dayProgress: {
        ...nextState.dayProgress,
        [today]: {
          ...nextProgress,
          completedAt: new Date().toISOString(),
          completedAtDateString: toDateStringWithTimezone(new Date()),
        },
      },
    };
  };

  const startReview = (date: string) => {
    const day = state.dayProgress[date];
    if (!day || !day.completedAt) {
      return;
    }

    setReviewSession({
      title: `Luyện lại ngày ${date}`,
      source: "day",
      sourceDate: date,
      wordIds: day.wordIds,
      solvedWordIds: [],
    });
    setInputAnswer("");
    setFeedback(null);
  };

  const startLearnedWordsPractice = () => {
    const learnedWordIds = pickRandomLearnedWordIds(state.learnedWordIds);
    if (learnedWordIds.length === 0) {
      return;
    }

    setReviewSession({
      title: "Luyện random 10 từ đã học",
      source: "learned-random",
      wordIds: shuffle([...learnedWordIds]),
      solvedWordIds: [],
    });
    setInputAnswer("");
    setFeedback(null);
  };

  const restartCurrentReview = () => {
    if (!reviewSession) {
      return;
    }

    if (reviewSession.source === "day" && reviewSession.sourceDate) {
      startReview(reviewSession.sourceDate);
      return;
    }

    startLearnedWordsPractice();
  };

  const moveWordToEnd = (wordId: number) => {
    if (reviewSession) {
      const currentOrder = reviewSession.wordIds;
      const index = currentOrder.indexOf(wordId);
      if (index <= -1) {
        return;
      }

      const nextOrder = [...currentOrder];
      const [movedWordId] = nextOrder.splice(index, 1);
      nextOrder.push(movedWordId);

      setReviewSession({
        ...reviewSession,
        wordIds: nextOrder,
      });
      return;
    }

    setDailyQuizOrder((currentOrder) => {
      const index = currentOrder.indexOf(wordId);
      if (index <= -1) {
        return currentOrder;
      }

      const nextOrder = [...currentOrder];
      const [movedWordId] = nextOrder.splice(index, 1);
      nextOrder.push(movedWordId);
      return nextOrder;
    });
  };

  const handleSkip = () => {
    if (!currentWord) {
      return;
    }

    moveWordToEnd(currentWord.id);
    setInputAnswer("");
    setFeedback("Đã bỏ qua. Từ này sẽ quay lại sau.");
  };

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!currentWord) {
      return;
    }

    const expected = normalizeAnswer(currentWord.en);
    const received = normalizeAnswer(inputAnswer);

    if (expected !== received) {
      moveWordToEnd(currentWord.id);
      setFeedback(
        `Sai rồi. Đáp án đúng là: ${currentWord.en}. Từ này sẽ quay lại sau.`,
      );
      setInputAnswer("");
      return;
    }

    if (reviewSession) {
      const solvedSet = new Set(reviewSession.solvedWordIds);
      solvedSet.add(currentWord.id);
      setReviewSession({
        ...reviewSession,
        solvedWordIds: Array.from(solvedSet),
      });
      setFeedback("Đúng!");
      setInputAnswer("");
      return;
    }

    const solvedSet = new Set(todayProgress.solvedWordIds);
    solvedSet.add(currentWord.id);

    const nextProgress: DayProgress = {
      ...todayProgress,
      solvedWordIds: Array.from(solvedSet),
    };

    const nextState: LearningState = {
      ...state,
      dayProgress: {
        ...state.dayProgress,
        [today]: nextProgress,
      },
    };

    const finalizedState = finishTodayIfNeeded(nextProgress, nextState);
    persistState(finalizedState);

    setFeedback("Đúng!");
    setInputAnswer("");
  };

  const reviewFinished = reviewSession
    ? reviewSession.solvedWordIds.length === reviewSession.wordIds.length
    : false;
  const pastDays = completedDays.filter((day) => day.date !== today);
  const dailyWords = todayProgress.wordIds
    .map((id) => getWordById(id))
    .filter((word): word is VocabularyItem => Boolean(word));
  const shouldShowDailyQuiz =
    !isTodayCompleted &&
    !reviewSession &&
    (dailyQuizStarted || todayProgress.solvedWordIds.length > 0);

  const startDailyQuiz = () => {
    setDailyQuizOrder(shuffle([...todayProgress.wordIds]));
    setDailyQuizStarted(true);
    setInputAnswer("");
    setFeedback(null);
  };

  return (
    <main className="mx-auto flex min-h-screen w-full max-w-4xl flex-col gap-4 px-4 py-8">
      <Card>
        <CardHeader>
          <CardTitle>Học tiếng Anh 10 từ mỗi ngày</CardTitle>
          <CardDescription>
            Mỗi ngày hệ thống chọn ngẫu nhiên 10 từ chưa học. Hoàn thành đủ 10
            từ để pass ngày hôm nay.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-wrap gap-2">
          <Badge variant="secondary">Tổng từ: {VOCABULARY.length}</Badge>
          <Badge variant="secondary">
            Đã học: {state.learnedWordIds.length}
          </Badge>
          <Badge variant="secondary">
            Ngày đã pass: {completedDays.length}
          </Badge>
        </CardContent>
        <CardFooter className="flex-col items-start gap-2">
          <p className="text-sm text-muted-foreground">Tiến độ tổng thể</p>
          <Progress value={learnedPercent} className="w-full" />
          {canPracticeLearnedWords && (
            <Button
              type="button"
              variant="outline"
              onClick={startLearnedWordsPractice}
            >
              Luyện random 10 từ đã học
            </Button>
          )}
        </CardFooter>
      </Card>

      {!isTodayCompleted && !reviewSession && !shouldShowDailyQuiz && (
        <Card>
          <CardHeader>
            <CardTitle>Từ vựng hôm nay ({today})</CardTitle>
            <CardDescription>
              Đây là 10 từ của hôm nay. Nhấn “Làm kiểm tra” để bắt đầu làm bài,
              lúc đó danh sách sẽ được ẩn đi.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid gap-2 sm:grid-cols-2">
              {dailyWords.map((word, index) => (
                <div key={word.id} className="rounded-lg border p-3 text-sm">
                  <span className="font-medium">{index + 1}. </span>
                  <span>{word.en}</span>
                  <span className="text-muted-foreground"> — {word.vi}</span>
                </div>
              ))}
            </div>
            <Button onClick={startDailyQuiz}>Làm kiểm tra</Button>
          </CardContent>
        </Card>
      )}

      {shouldShowDailyQuiz && (
        <Card>
          <CardHeader>
            <CardTitle>Nhiệm vụ hôm nay ({today})</CardTitle>
            <CardDescription>
              Đã đúng {doneCount}/{totalCount} từ. Phải hoàn thành đủ mới pass
              hôm nay.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <Progress value={progressPercent} />
            {currentWord ? (
              <form className="space-y-3" onSubmit={handleSubmit}>
                <div className="rounded-lg border p-4 text-lg font-semibold">
                  {currentWord.vi}
                </div>
                <Input
                  placeholder="Nhập từ tiếng Anh"
                  value={inputAnswer}
                  onChange={(event) => setInputAnswer(event.target.value)}
                />
                <div className="flex gap-2">
                  <Button type="submit">Kiểm tra</Button>
                  <Button type="button" variant="outline" onClick={handleSkip}>
                    Skip
                  </Button>
                </div>
              </form>
            ) : (
              <p>Không còn từ nào cho hôm nay.</p>
            )}
            {feedback && (
              <p className="text-sm text-muted-foreground">{feedback}</p>
            )}
          </CardContent>
        </Card>
      )}

      {isTodayCompleted && !reviewSession && (
        <Card>
          <CardHeader>
            <CardTitle>Hôm nay đã pass ({today})</CardTitle>
            <CardDescription>
              Bạn cần chờ sang ngày mai để nhận 10 từ mới. Có thể luyện lại hôm
              nay hoặc các ngày trước.
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-3">
            <Button onClick={() => startReview(today)}>
              Làm lại 10 từ hôm nay
            </Button>
            {canPracticeLearnedWords && (
              <Button variant="outline" onClick={startLearnedWordsPractice}>
                Học & kiểm tra random từ đã học
              </Button>
            )}
            {pastDays.length > 0 && (
              <div className="space-y-2">
                <p className="text-sm font-medium">Luyện lại ngày trước:</p>
                <div className="flex flex-wrap gap-2">
                  {pastDays.map((day) => (
                    <Button
                      key={day.date}
                      variant="outline"
                      onClick={() => startReview(day.date)}
                    >
                      {day.date}
                    </Button>
                  ))}
                </div>
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {reviewSession && (
        <Card>
          <CardHeader>
            <CardTitle>{reviewSession.title}</CardTitle>
            <CardDescription>
              Đã đúng {doneCount}/{totalCount} từ trong lượt luyện này.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <Progress value={progressPercent} />
            {reviewFinished ? (
              <div className="space-y-2">
                <p>Bạn đã hoàn thành lượt luyện này.</p>
                <div className="flex gap-2">
                  <Button onClick={restartCurrentReview}>
                    Làm lại lượt này
                  </Button>
                  <Button
                    variant="outline"
                    onClick={() => setReviewSession(null)}
                  >
                    Thoát luyện
                  </Button>
                </div>
              </div>
            ) : currentWord ? (
              <form className="space-y-3" onSubmit={handleSubmit}>
                <div className="rounded-lg border p-4 text-lg font-semibold">
                  {currentWord.vi}
                </div>
                <Input
                  placeholder="Nhập từ tiếng Anh"
                  value={inputAnswer}
                  onChange={(event) => setInputAnswer(event.target.value)}
                />
                <div className="flex gap-2">
                  <Button type="submit">Kiểm tra</Button>
                  <Button type="button" variant="outline" onClick={handleSkip}>
                    Skip
                  </Button>
                </div>
              </form>
            ) : null}
            {feedback && (
              <p className="text-sm text-muted-foreground">{feedback}</p>
            )}
          </CardContent>
        </Card>
      )}
    </main>
  );
}

export default App;
