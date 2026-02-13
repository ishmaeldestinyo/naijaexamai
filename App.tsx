import React, { useState, useEffect } from "react";
import {
  SafeAreaView,
  View,
  Text,
  TouchableOpacity,
  ScrollView,
  StyleSheet,
  Alert,
  ActivityIndicator,
  StatusBar,
  Platform,
} from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";

type Question = {
  id: number;
  question: string;
  options: string[];
  correctAnswer: number;
  explanation: string;
};

type ExamConfig = {
  year: string;
  subject: string;
};

type ExamSession = {
  config: ExamConfig;
  questions: Question[];
  currentIndex: number;
  answers: (number | null)[];
  reviewMode: boolean[];
};

type ExamResult = {
  year: string;
  subject: string;
  score: number;
  total: number;
  date: number;
};

const OPENAI_API_KEY = ""; //TODO: Add your OpenAI API key here. For security, consider using environment variables or secure storage in production.

const STORAGE_HISTORY_KEY = "prep9ja:history";
const STORAGE_SESSION_KEY = "prep9ja:session";

const EXAM_YEARS = ["2025", "2024", "2023", "2022", "2021", "2020", "2019"];

const SUBJECTS = [
  "Mathematics",
  "English Language",
  "Physics",
  "Chemistry",
  "Biology",
  "Economics",
  "Literature in English",
  "Government",
  "Commerce",
  "Accounting",
  "Geography",
  "Agricultural Science",
  "Christian Religious Studies",
  "Islamic Religious Studies",
  "Civic Education",
  "Computer Studies",
];

/* Helper for OpenAI */
async function callOpenAI(prompt: string): Promise<string> {
  const body = {
    model: "gpt-4o-mini",
    messages: [
      {
        role: "system",
        content: "You are an expert JAMB examination question generator. Generate questions in valid JSON format only.",
      },
      { role: "user", content: prompt },
    ],
    max_tokens: 2000,
    temperature: 0.7,
  };

  const resp = await fetch("https://api.openai.com/v1/chat/completions", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${OPENAI_API_KEY}`,
    },
    body: JSON.stringify(body),
  });

  if (!resp.ok) {
    const text = await resp.text();
    throw new Error(`OpenAI error: ${resp.status} ${text}`);
  }

  const data = await resp.json();
  return data?.choices?.[0]?.message?.content ?? "";
}

// Generate exam questions using OpenAI
async function generateExamQuestions(
  year: string,
  subject: string
): Promise<Question[]> {
  const prompt = `Generate 10 JAMB examination questions for ${subject} from the ${year} exam year. 

Format as JSON array with this exact structure:
[
  {
    "question": "Question text here",
    "options": ["A. Option 1", "B. Option 2", "C. Option 3", "D. Option 4"],
    "correctAnswer": 0,
    "explanation": "Detailed explanation of why this answer is correct"
  }
]

Requirements:
- Questions should be at JAMB difficulty level for ${year}
- Include 4 options (A, B, C, D)
- correctAnswer is the index (0-3) of the correct option
- Provide clear, educational explanations
- Make questions relevant to Nigerian curriculum
- Return ONLY the JSON array, no other text`;

  const response = await callOpenAI(prompt);

  // Parse response
  let jsonStr = response.trim();
  if (jsonStr.includes("```json")) {
    jsonStr = jsonStr.split("```json")[1].split("```")[0].trim();
  } else if (jsonStr.includes("```")) {
    jsonStr = jsonStr.split("```")[1].split("```")[0].trim();
  }

  const questions = JSON.parse(jsonStr);

  if (!Array.isArray(questions) || questions.length === 0) {
    throw new Error("Invalid questions format");
  }

  const formattedQuestions = questions.map((q, idx) => ({
    id: idx + 1,
    question: q.question,
    options: q.options,
    correctAnswer: q.correctAnswer,
    explanation: q.explanation,
  }));

  return formattedQuestions;
}

export default function Prep9jaExamApp() {
  const [screen, setScreen] = useState<"home" | "year" | "subject" | "exam" | "results">("home");
  const [selectedYear, setSelectedYear] = useState<string>("");
  const [selectedSubject, setSelectedSubject] = useState<string>("");
  const [session, setSession] = useState<ExamSession | null>(null);
  const [loading, setLoading] = useState(false);
  const [results, setResults] = useState<ExamResult | null>(null);
  const [history, setHistory] = useState<ExamResult[]>([]);

  // Load saved data on mount
  useEffect(() => {
    (async () => {
      try {
        const h = await AsyncStorage.getItem(STORAGE_HISTORY_KEY);
        const s = await AsyncStorage.getItem(STORAGE_SESSION_KEY);
        if (h) setHistory(JSON.parse(h));
        if (s) {
          const savedSession = JSON.parse(s);
          setSession(savedSession);
          setSelectedYear(savedSession.config.year);
          setSelectedSubject(savedSession.config.subject);
          setScreen("exam");
        }
      } catch (e) {
        console.warn("Load storage error", e);
      }
    })();
  }, []);

  // Save session automatically
  useEffect(() => {
    if (session) {
      AsyncStorage.setItem(STORAGE_SESSION_KEY, JSON.stringify(session));
    }
  }, [session]);

  const saveHistory = async (newEntry: ExamResult) => {
    const updated = [newEntry, ...history].slice(0, 20);
    setHistory(updated);
    await AsyncStorage.setItem(STORAGE_HISTORY_KEY, JSON.stringify(updated));
  };

  const handleYearSelect = (year: string) => {
    setSelectedYear(year);
    setScreen("subject");
  };

  const handleSubjectSelect = async (subject: string) => {
    setSelectedSubject(subject);
    setLoading(true);
    
    try {
      const questions = await generateExamQuestions(selectedYear, subject);
      
      setSession({
        config: { year: selectedYear, subject },
        questions,
        currentIndex: 0,
        answers: new Array(questions.length).fill(null),
        reviewMode: new Array(questions.length).fill(false),
      });
      
      setScreen("exam");
    } catch (error) {
      Alert.alert("Error", "Failed to load exam questions. Please try again.");
      console.error(error);
    } finally {
      setLoading(false);
    }
  };

  const selectAnswer = (optionIndex: number) => {
    if (!session) return;
    
    const newAnswers = [...session.answers];
    newAnswers[session.currentIndex] = optionIndex;
    setSession({ ...session, answers: newAnswers });
  };

  const toggleReview = () => {
    if (!session) return;
    
    const newReviewMode = [...session.reviewMode];
    newReviewMode[session.currentIndex] = !newReviewMode[session.currentIndex];
    setSession({ ...session, reviewMode: newReviewMode });
  };

  const nextQuestion = () => {
    if (!session || session.currentIndex >= session.questions.length - 1) return;
    setSession({ ...session, currentIndex: session.currentIndex + 1 });
  };

  const previousQuestion = () => {
    if (!session || session.currentIndex <= 0) return;
    setSession({ ...session, currentIndex: session.currentIndex - 1 });
  };

  const submitExam = () => {
    if (!session) return;

    const unansweredCount = session.answers.filter(a => a === null).length;
    
    if (unansweredCount > 0) {
      Alert.alert(
        "Incomplete Exam",
        `You have ${unansweredCount} unanswered question(s). Do you want to submit anyway?`,
        [
          { text: "Review", style: "cancel" },
          { text: "Submit", onPress: calculateResults },
        ]
      );
    } else {
      calculateResults();
    }
  };

  const calculateResults = async () => {
    if (!session) return;

    let correct = 0;
    session.answers.forEach((answer, idx) => {
      if (answer === session.questions[idx].correctAnswer) {
        correct++;
      }
    });

    const result: ExamResult = {
      year: session.config.year,
      subject: session.config.subject,
      score: correct,
      total: session.questions.length,
      date: Date.now(),
    };

    setResults(result);
    await saveHistory(result);
    await AsyncStorage.removeItem(STORAGE_SESSION_KEY);
    setScreen("results");
  };

  const finishExam = () => {
    Alert.alert(
      "Finish Exam",
      "Are you sure you want to finish and see your results?",
      [
        { text: "Cancel", style: "cancel" },
        { text: "Finish", onPress: calculateResults },
      ]
    );
  };

  const retryExam = async () => {
    if (!session) return;
    
    setLoading(true);
    try {
      const questions = await generateExamQuestions(
        session.config.year,
        session.config.subject
      );
      
      setSession({
        config: session.config,
        questions,
        currentIndex: 0,
        answers: new Array(questions.length).fill(null),
        reviewMode: new Array(questions.length).fill(false),
      });
      
      setResults(null);
      setScreen("exam");
    } catch (error) {
      Alert.alert("Error", "Failed to load new questions. Please try again.");
    } finally {
      setLoading(false);
    }
  };

  const goToMainMenu = () => {
    Alert.alert(
      "Return to Main Menu",
      "Your progress will be lost. Are you sure?",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Continue",
          onPress: () => {
            setScreen("home");
            setSelectedYear("");
            setSelectedSubject("");
            setSession(null);
            setResults(null);
          },
        },
      ]
    );
  };

  // Home Screen - Redesigned with Cards
  const renderHomeScreen = () => (
    <View style={styles.screenContainer}>
      <View style={styles.heroSection}>
        <Text style={styles.heroTitle}>Naija Exams AI</Text>
        <Text style={styles.heroSubtitle}>Master Your WAEC,NECO & JAMB Exams</Text>
        <View style={styles.heroBadge}>
          <Text style={styles.heroBadgeText}>🎓 AI-Powered Learning</Text>
        </View>
      </View>

      <ScrollView
        style={styles.scrollContent}
        contentContainerStyle={styles.scrollContentContainer}
      >
        <View style={styles.welcomeSection}>
          <Text style={styles.welcomeHeading}>Welcome Back!</Text>
          <Text style={styles.welcomeDescription}>
            Practice with AI-generated past questions tailored to JAMB standards. 
            Track your progress and master every subject.
          </Text>
        </View>

        <TouchableOpacity
          style={styles.startExamCard}
          onPress={() => setScreen("year")}
        >
          <View style={styles.startExamIcon}>
            <Text style={styles.startExamIconText}>📝</Text>
          </View>
          <View style={styles.startExamContent}>
            <Text style={styles.startExamTitle}>Start Practice Exam</Text>
            <Text style={styles.startExamSubtitle}>Choose year & subject</Text>
          </View>
          <Text style={styles.startExamArrow}>→</Text>
        </TouchableOpacity>

        <View style={styles.featureGrid}>
          <View style={styles.featureCard}>
            <Text style={styles.featureIcon}>🤖</Text>
            <Text style={styles.featureTitle}>AI Generated</Text>
            <Text style={styles.featureText}>10 questions per exam</Text>
          </View>
          <View style={styles.featureCard}>
            <Text style={styles.featureIcon}>⚡</Text>
            <Text style={styles.featureTitle}>Instant Feedback</Text>
            <Text style={styles.featureText}>Detailed explanations</Text>
          </View>
          <View style={styles.featureCard}>
            <Text style={styles.featureIcon}>📊</Text>
            <Text style={styles.featureTitle}>Track Progress</Text>
            <Text style={styles.featureText}>Monitor your scores</Text>
          </View>
          <View style={styles.featureCard}>
            <Text style={styles.featureIcon}>🎯</Text>
            <Text style={styles.featureTitle}>Self Paced</Text>
            <Text style={styles.featureText}>No time pressure</Text>
          </View>
        </View>
      </ScrollView>
    </View>
  );

  // Year Selection Screen - Card Grid
  const renderYearScreen = () => (
    <View style={styles.screenContainer}>
      <View style={styles.topBar}>
        <TouchableOpacity onPress={() => setScreen("home")} style={styles.backBtn}>
          <Text style={styles.backBtnText}>←</Text>
        </TouchableOpacity>
        <Text style={styles.topBarTitle}>Select Year</Text>
        <View style={styles.backBtn} />
      </View>

      <ScrollView
        style={styles.scrollContent}
        contentContainerStyle={styles.scrollContentContainer}
      >
        <View style={styles.selectionHeader}>
          <Text style={styles.selectionTitle}>Choose Exam Year</Text>
          <Text style={styles.selectionSubtitle}>
            Select the year for practice questions
          </Text>
        </View>

        <View style={styles.yearGrid}>
          {EXAM_YEARS.map((year) => (
            <TouchableOpacity
              key={year}
              style={styles.yearCard}
              onPress={() => handleYearSelect(year)}
            >
              <Text style={styles.yearCardYear}>{year}</Text>
              <Text style={styles.yearCardLabel}>JAMB</Text>
            </TouchableOpacity>
          ))}
        </View>
      </ScrollView>
    </View>
  );

  // Subject Selection Screen
  const renderSubjectScreen = () => (
    <View style={styles.screenContainer}>
      <View style={styles.topBar}>
        <TouchableOpacity onPress={() => setScreen("year")} style={styles.backBtn}>
          <Text style={styles.backBtnText}>←</Text>
        </TouchableOpacity>
        <Text style={styles.topBarTitle}>Select Subject</Text>
        <View style={styles.backBtn} />
      </View>

      <ScrollView
        style={styles.scrollContent}
        contentContainerStyle={styles.scrollContentContainer}
      >
        <View style={styles.selectedYearBanner}>
          <Text style={styles.selectedYearText}>📅 {selectedYear} Exam Year</Text>
        </View>

        <View style={styles.selectionHeader}>
          <Text style={styles.selectionTitle}>Choose Subject</Text>
          <Text style={styles.selectionSubtitle}>
            Select your exam subject to begin
          </Text>
        </View>

        {loading ? (
          <View style={styles.loadingBox}>
            <ActivityIndicator size="large" color="#2299fb" />
            <Text style={styles.loadingTitle}>Creating Your Exam...</Text>
            <Text style={styles.loadingSubtitle}>Generating questions with AI</Text>
          </View>
        ) : (
          <View style={styles.subjectList}>
            {SUBJECTS.map((subject) => (
              <TouchableOpacity
                key={subject}
                style={styles.subjectCard}
                onPress={() => handleSubjectSelect(subject)}
              >
                <View style={styles.subjectCardContent}>
                  <Text style={styles.subjectCardEmoji}>📚</Text>
                  <Text style={styles.subjectCardText}>{subject}</Text>
                </View>
                <Text style={styles.subjectCardArrow}>→</Text>
              </TouchableOpacity>
            ))}
          </View>
        )}
      </ScrollView>
    </View>
  );

  // Exam Screen - Modern Layout
  const renderExamScreen = () => {
    if (!session) return null;

    const currentQ = session.questions[session.currentIndex];
    const userAnswer = session.answers[session.currentIndex];
    const isReviewing = session.reviewMode[session.currentIndex];
    const isAnswered = userAnswer !== null;
    const isCorrect = userAnswer === currentQ.correctAnswer;

    return (
      <View style={styles.screenContainer}>
        <View style={styles.examTopBar}>
          <TouchableOpacity onPress={goToMainMenu} style={styles.examMenuBtn}>
            <Text style={styles.examMenuText}>☰</Text>
          </TouchableOpacity>
          <View style={styles.examTopInfo}>
            <Text style={styles.examTopSubject}>{session.config.subject}</Text>
            <Text style={styles.examTopProgress}>
              {session.currentIndex + 1}/{session.questions.length}
            </Text>
          </View>
          <View style={styles.examYearChip}>
            <Text style={styles.examYearText}>{session.config.year}</Text>
          </View>
        </View>

        <ScrollView
          style={styles.scrollContent}
          contentContainerStyle={styles.examScrollContent}
        >
          <View style={styles.questionSection}>
            <View style={styles.questionBadge}>
              <Text style={styles.questionBadgeText}>Question {session.currentIndex + 1}</Text>
            </View>

            <Text style={styles.questionPrompt}>{currentQ.question}</Text>

            <View style={styles.optionsList}>
              {currentQ.options.map((option, idx) => {
                const isSelected = userAnswer === idx;
                const isCorrectAnswer = idx === currentQ.correctAnswer;
                const showFeedback = isReviewing && isAnswered;

                let cardStyle = [styles.optionCard];
                if (isSelected && !isReviewing) {
                  cardStyle.push(styles.optionCardSelected);
                }
                if (showFeedback && isCorrectAnswer) {
                  cardStyle.push(styles.optionCardCorrect);
                }
                if (showFeedback && isSelected && !isCorrectAnswer) {
                  cardStyle.push(styles.optionCardWrong);
                }

                return (
                  <TouchableOpacity
                    key={idx}
                    style={cardStyle}
                    onPress={() => selectAnswer(idx)}
                    disabled={isReviewing}
                  >
                    <Text style={styles.optionCardText}>{option}</Text>
                    {showFeedback && isCorrectAnswer && (
                      <View style={styles.correctBadge}>
                        <Text style={styles.correctBadgeText}>✓</Text>
                      </View>
                    )}
                    {showFeedback && isSelected && !isCorrectAnswer && (
                      <View style={styles.wrongBadge}>
                        <Text style={styles.wrongBadgeText}>✗</Text>
                      </View>
                    )}
                  </TouchableOpacity>
                );
              })}
            </View>

            {isAnswered && !isReviewing && (
              <TouchableOpacity style={styles.checkAnswerBtn} onPress={toggleReview}>
                <Text style={styles.checkAnswerText}>Check Answer</Text>
              </TouchableOpacity>
            )}

            {isReviewing && (
              <View style={styles.explanationSection}>
                <View style={styles.resultHeader}>
                  <Text style={isCorrect ? styles.resultCorrectText : styles.resultWrongText}>
                    {isCorrect ? "✓ Correct!" : "✗ Incorrect"}
                  </Text>
                </View>
                <View style={styles.explanationBox}>
                  <Text style={styles.explanationLabel}>Explanation:</Text>
                  <Text style={styles.explanationContent}>{currentQ.explanation}</Text>
                </View>
                <TouchableOpacity style={styles.continueBtn} onPress={toggleReview}>
                  <Text style={styles.continueBtnText}>Continue</Text>
                </TouchableOpacity>
              </View>
            )}
          </View>

          <View style={styles.navigationSection}>
            <View style={styles.navButtons}>
              <TouchableOpacity
                style={[
                  styles.navBtn,
                  session.currentIndex === 0 && styles.navBtnDisabled,
                ]}
                onPress={previousQuestion}
                disabled={session.currentIndex === 0}
              >
                <Text style={styles.navBtnText}>← Previous</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={[
                  styles.navBtn,
                  session.currentIndex === session.questions.length - 1 && styles.navBtnDisabled,
                ]}
                onPress={nextQuestion}
                disabled={session.currentIndex === session.questions.length - 1}
              >
                <Text style={styles.navBtnText}>Next →</Text>
              </TouchableOpacity>
            </View>

            <TouchableOpacity style={styles.finishExamBtn} onPress={finishExam}>
              <Text style={styles.finishExamText}>🏁 Finish Exam</Text>
            </TouchableOpacity>
          </View>
        </ScrollView>
      </View>
    );
  };

  // Results Screen - Clean Design
  const renderResultsScreen = () => {
    if (!results) return null;

    const percentage = (results.score / results.total) * 100;
    const passed = percentage >= 50;

    return (
      <View style={styles.screenContainer}>
        <View style={styles.resultsTopBar}>
          <Text style={styles.resultsTopText}>Exam Complete</Text>
        </View>

        <ScrollView
          style={styles.scrollContent}
          contentContainerStyle={styles.resultsScrollContent}
        >
          <View style={styles.resultsMainCard}>
            <Text style={styles.resultsEmoji}>{passed ? "🎉" : "💪"}</Text>
            <Text style={styles.resultsHeading}>
              {passed ? "Well Done!" : "Keep Going!"}
            </Text>
            <Text style={styles.resultsMessage}>
              {passed ? "You passed the exam!" : "Practice makes perfect"}
            </Text>

            <View style={styles.scoreDisplay}>
              <Text style={styles.scorePercent}>{percentage.toFixed(0)}%</Text>
              <Text style={styles.scoreRatio}>
                {results.score} / {results.total} Correct
              </Text>
            </View>

            <View style={styles.resultsInfo}>
              <View style={styles.resultsInfoRow}>
                <Text style={styles.resultsInfoLabel}>Subject:</Text>
                <Text style={styles.resultsInfoValue}>{results.subject}</Text>
              </View>
              <View style={styles.resultsInfoRow}>
                <Text style={styles.resultsInfoLabel}>Year:</Text>
                <Text style={styles.resultsInfoValue}>{results.year}</Text>
              </View>
            </View>
          </View>

          <View style={styles.resultsActions}>
            <TouchableOpacity
              style={styles.retryExamBtn}
              onPress={retryExam}
              disabled={loading}
            >
              {loading ? (
                <ActivityIndicator color="#fff" />
              ) : (
                <Text style={styles.retryExamText}>🔄 Try Again</Text>
              )}
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.changeSubBtn}
              onPress={() => {
                setScreen("subject");
                setSession(null);
                setResults(null);
              }}
            >
              <Text style={styles.changeSubText}>📚 Change Subject</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.homeBtn}
              onPress={() => {
                setScreen("home");
                setSelectedYear("");
                setSelectedSubject("");
                setSession(null);
                setResults(null);
              }}
            >
              <Text style={styles.homeBtnText}>🏠 Home</Text>
            </TouchableOpacity>
          </View>
        </ScrollView>
      </View>
    );
  };

  return (
    <SafeAreaView style={styles.container}>
      <StatusBar barStyle="light-content" backgroundColor="#2299fb" />
      {screen === "home" && renderHomeScreen()}
      {screen === "year" && renderYearScreen()}
      {screen === "subject" && renderSubjectScreen()}
      {screen === "exam" && renderExamScreen()}
      {screen === "results" && renderResultsScreen()}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#f8fafc",
  },
  screenContainer: {
    flex: 1,
  },
  
  // Hero Section (Home)
  heroSection: {
    backgroundColor: "#2299fb",
    paddingVertical: 50,
    paddingHorizontal: 24,
    alignItems: "center",
    borderBottomLeftRadius: 32,
    borderBottomRightRadius: 32,
  },
  heroTitle: {
    fontSize: 48,
    fontWeight: "900",
    color: "#fff",
    letterSpacing: 1,
  },
  heroSubtitle: {
    fontSize: 18,
    color: "#e0f2fe",
    marginTop: 8,
    fontWeight: "600",
  },
  heroBadge: {
    backgroundColor: "rgba(255,255,255,0.2)",
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 20,
    marginTop: 16,
  },
  heroBadgeText: {
    color: "#fff",
    fontSize: 14,
    fontWeight: "700",
  },
  
  scrollContent: {
    flex: 1,
  },
  scrollContentContainer: {
    padding: 20,
  },
  
  // Welcome Section
  welcomeSection: {
    marginBottom: 24,
  },
  welcomeHeading: {
    fontSize: 28,
    fontWeight: "800",
    color: "#1e293b",
    marginBottom: 8,
  },
  welcomeDescription: {
    fontSize: 15,
    color: "#64748b",
    lineHeight: 22,
  },
  
  // Start Exam Card
  startExamCard: {
    backgroundColor: "#2299fb",
    padding: 20,
    borderRadius: 16,
    flexDirection: "row",
    alignItems: "center",
    marginBottom: 24,
    shadowColor: "#2299fb",
    shadowOpacity: 0.3,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
    elevation: 8,
  },
  startExamIcon: {
    width: 56,
    height: 56,
    backgroundColor: "rgba(255,255,255,0.2)",
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
    marginRight: 16,
  },
  startExamIconText: {
    fontSize: 28,
  },
  startExamContent: {
    flex: 1,
  },
  startExamTitle: {
    fontSize: 18,
    fontWeight: "700",
    color: "#fff",
    marginBottom: 4,
  },
  startExamSubtitle: {
    fontSize: 13,
    color: "#e0f2fe",
  },
  startExamArrow: {
    fontSize: 24,
    color: "#fff",
    fontWeight: "700",
  },
  
  // Feature Grid
  featureGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "space-between",
  },
  featureCard: {
    backgroundColor: "#fff",
    width: "48%",
    padding: 20,
    borderRadius: 16,
    alignItems: "center",
    marginBottom: 16,
    shadowColor: "#000",
    shadowOpacity: 0.05,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 },
    elevation: 3,
  },
  featureIcon: {
    fontSize: 36,
    marginBottom: 12,
  },
  featureTitle: {
    fontSize: 15,
    fontWeight: "700",
    color: "#1e293b",
    marginBottom: 4,
    textAlign: "center",
  },
  featureText: {
    fontSize: 12,
    color: "#64748b",
    textAlign: "center",
  },
  
  // Top Bar
  topBar: {
    backgroundColor: "#2299fb",
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingVertical: 16,
    paddingHorizontal: 20,
  },
  backBtn: {
    width: 40,
    height: 40,
    alignItems: "center",
    justifyContent: "center",
  },
  backBtnText: {
    fontSize: 24,
    color: "#fff",
    fontWeight: "700",
  },
  topBarTitle: {
    fontSize: 18,
    fontWeight: "700",
    color: "#fff",
  },
  
  // Selection Header
  selectionHeader: {
    marginBottom: 24,
  },
  selectionTitle: {
    fontSize: 26,
    fontWeight: "800",
    color: "#1e293b",
    marginBottom: 6,
  },
  selectionSubtitle: {
    fontSize: 14,
    color: "#64748b",
    marginBottom: 4,
  },
  
  // Year Grid
  yearGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "space-between",
  },
  yearCard: {
    backgroundColor: "#fff",
    width: "48%",
    padding: 32,
    borderRadius: 16,
    alignItems: "center",
    marginBottom: 16,
    shadowColor: "#2299fb",
    shadowOpacity: 0.15,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 3 },
    elevation: 5,
    borderWidth: 2,
    borderColor: "#e0f2fe",
  },
  yearCardYear: {
    fontSize: 36,
    fontWeight: "900",
    color: "#2299fb",
    marginBottom: 8,
  },
  yearCardLabel: {
    fontSize: 13,
    color: "#64748b",
    fontWeight: "600",
  },
  
  // Selected Year Banner
  selectedYearBanner: {
    backgroundColor: "#2299fb",
    paddingHorizontal: 20,
    paddingVertical: 12,
    borderRadius: 24,
    alignSelf: "flex-start",
    marginBottom: 20,
  },
  selectedYearText: {
    color: "#fff",
    fontSize: 15,
    fontWeight: "700",
  },
  
  // Loading
  loadingBox: {
    alignItems: "center",
    paddingVertical: 60,
    backgroundColor: "#fff",
    borderRadius: 16,
    marginTop: 20,
  },
  loadingTitle: {
    marginTop: 16,
    fontSize: 18,
    color: "#1e293b",
    fontWeight: "700",
  },
  loadingSubtitle: {
    marginTop: 6,
    fontSize: 14,
    color: "#64748b",
  },
  
  // Subject List
  subjectList: {
    marginTop: 8,
  },
  subjectCard: {
    backgroundColor: "#fff",
    padding: 18,
    borderRadius: 12,
    marginBottom: 12,
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    shadowColor: "#000",
    shadowOpacity: 0.06,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 2 },
    elevation: 3,
    borderLeftWidth: 4,
    borderLeftColor: "#2299fb",
  },
  subjectCardContent: {
    flexDirection: "row",
    alignItems: "center",
    flex: 1,
  },
  subjectCardEmoji: {
    fontSize: 24,
    marginRight: 12,
  },
  subjectCardText: {
    fontSize: 16,
    color: "#1e293b",
    fontWeight: "600",
  },
  subjectCardArrow: {
    fontSize: 20,
    color: "#2299fb",
    fontWeight: "700",
  },
  
  // Exam Top Bar
  examTopBar: {
    backgroundColor: "#2299fb",
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingVertical: 16,
    paddingHorizontal: 16,
  },
  examMenuBtn: {
    width: 40,
    height: 40,
    backgroundColor: "rgba(255,255,255,0.2)",
    borderRadius: 8,
    alignItems: "center",
    justifyContent: "center",
  },
  examMenuText: {
    fontSize: 20,
    color: "#fff",
    fontWeight: "700",
  },
  examTopInfo: {
    alignItems: "center",
  },
  examTopSubject: {
    fontSize: 15,
    color: "#fff",
    fontWeight: "700",
    marginBottom: 4,
  },
  examTopProgress: {
    fontSize: 13,
    color: "#e0f2fe",
    fontWeight: "600",
  },
  examYearChip: {
    backgroundColor: "rgba(255,255,255,0.2)",
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 12,
  },
  examYearText: {
    color: "#fff",
    fontSize: 13,
    fontWeight: "700",
  },
  
  examScrollContent: {
    padding: 16,
    paddingBottom: 32,
  },
  
  // Question Section
  questionSection: {
    backgroundColor: "#fff",
    padding: 24,
    borderRadius: 16,
    marginBottom: 16,
    shadowColor: "#000",
    shadowOpacity: 0.08,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
    elevation: 5,
  },
  questionBadge: {
    backgroundColor: "#e0f2fe",
    alignSelf: "flex-start",
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 20,
    marginBottom: 16,
  },
  questionBadgeText: {
    color: "#2299fb",
    fontSize: 13,
    fontWeight: "700",
    textTransform: "uppercase",
    letterSpacing: 0.5,
  },
  questionPrompt: {
    fontSize: 18,
    color: "#1e293b",
    lineHeight: 28,
    fontWeight: "600",
    marginBottom: 24,
  },
  
  // Options
  optionsList: {
    marginBottom: 16,
  },
  optionCard: {
    backgroundColor: "#f8fafc",
    padding: 16,
    borderRadius: 12,
    marginBottom: 12,
    borderWidth: 2,
    borderColor: "#e2e8f0",
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  optionCardSelected: {
    borderColor: "#2299fb",
    backgroundColor: "#eff6ff",
  },
  optionCardCorrect: {
    borderColor: "#10b981",
    backgroundColor: "#d1fae5",
  },
  optionCardWrong: {
    borderColor: "#ef4444",
    backgroundColor: "#fee2e2",
  },
  optionCardText: {
    fontSize: 15,
    color: "#1e293b",
    flex: 1,
    fontWeight: "500",
  },
  correctBadge: {
    width: 28,
    height: 28,
    backgroundColor: "#10b981",
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
  },
  correctBadgeText: {
    color: "#fff",
    fontSize: 16,
    fontWeight: "800",
  },
  wrongBadge: {
    width: 28,
    height: 28,
    backgroundColor: "#ef4444",
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
  },
  wrongBadgeText: {
    color: "#fff",
    fontSize: 16,
    fontWeight: "800",
  },
  
  // Check Answer Button
  checkAnswerBtn: {
    backgroundColor: "#2299fb",
    paddingVertical: 14,
    borderRadius: 12,
    alignItems: "center",
  },
  checkAnswerText: {
    color: "#fff",
    fontSize: 16,
    fontWeight: "700",
  },
  
  // Explanation Section
  explanationSection: {
    marginTop: 20,
  },
  resultHeader: {
    marginBottom: 16,
  },
  resultCorrectText: {
    fontSize: 18,
    fontWeight: "800",
    color: "#10b981",
  },
  resultWrongText: {
    fontSize: 18,
    fontWeight: "800",
    color: "#ef4444",
  },
  explanationBox: {
    backgroundColor: "#fef3c7",
    padding: 16,
    borderRadius: 12,
    borderLeftWidth: 4,
    borderLeftColor: "#f59e0b",
    marginBottom: 16,
  },
  explanationLabel: {
    fontSize: 14,
    fontWeight: "800",
    color: "#92400e",
    marginBottom: 8,
  },
  explanationContent: {
    fontSize: 14,
    color: "#78350f",
    lineHeight: 21,
  },
  continueBtn: {
    backgroundColor: "#64748b",
    paddingVertical: 14,
    borderRadius: 12,
    alignItems: "center",
  },
  continueBtnText: {
    color: "#fff",
    fontSize: 16,
    fontWeight: "700",
  },
  
  // Navigation Section
  navigationSection: {
    marginTop: 8,
  },
  navButtons: {
    flexDirection: "row",
    justifyContent: "space-between",
    marginBottom: 12,
  },
  navBtn: {
    backgroundColor: "#2299fb",
    paddingVertical: 14,
    paddingHorizontal: 20,
    borderRadius: 12,
    flex: 0.48,
  },
  navBtnDisabled: {
    backgroundColor: "#cbd5e1",
  },
  navBtnText: {
    color: "#fff",
    fontSize: 15,
    fontWeight: "700",
    textAlign: "center",
  },
  finishExamBtn: {
    backgroundColor: "#8b5cf6",
    paddingVertical: 16,
    borderRadius: 12,
    alignItems: "center",
  },
  finishExamText: {
    color: "#fff",
    fontSize: 16,
    fontWeight: "700",
  },
  
  // Results Screen
  resultsTopBar: {
    backgroundColor: "#2299fb",
    paddingVertical: 20,
    paddingHorizontal: 20,
    alignItems: "center",
  },
  resultsTopText: {
    color: "#fff",
    fontSize: 20,
    fontWeight: "800",
  },
  resultsScrollContent: {
    padding: 20,
    paddingBottom: 32,
  },
  resultsMainCard: {
    backgroundColor: "#fff",
    padding: 32,
    borderRadius: 20,
    alignItems: "center",
    shadowColor: "#2299fb",
    shadowOpacity: 0.2,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 6 },
    elevation: 8,
    marginBottom: 20,
  },
  resultsEmoji: {
    fontSize: 80,
    marginBottom: 20,
  },
  resultsHeading: {
    fontSize: 32,
    fontWeight: "900",
    color: "#1e293b",
    marginBottom: 8,
  },
  resultsMessage: {
    fontSize: 15,
    color: "#64748b",
    marginBottom: 32,
    textAlign: "center",
  },
  scoreDisplay: {
    alignItems: "center",
    marginBottom: 32,
  },
  scorePercent: {
    fontSize: 64,
    fontWeight: "900",
    color: "#2299fb",
    marginBottom: 8,
  },
  scoreRatio: {
    fontSize: 18,
    color: "#64748b",
    fontWeight: "600",
  },
  resultsInfo: {
    width: "100%",
    backgroundColor: "#f8fafc",
    padding: 20,
    borderRadius: 12,
  },
  resultsInfoRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 12,
  },
  resultsInfoLabel: {
    fontSize: 15,
    color: "#64748b",
    fontWeight: "600",
  },
  resultsInfoValue: {
    fontSize: 16,
    color: "#1e293b",
    fontWeight: "700",
  },
  
  // Results Actions
  resultsActions: {
    gap: 12,
  },
  retryExamBtn: {
    backgroundColor: "#2299fb",
    paddingVertical: 16,
    borderRadius: 12,
    alignItems: "center",
    shadowColor: "#2299fb",
    shadowOpacity: 0.3,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 4 },
    elevation: 5,
  },
  retryExamText: {
    color: "#fff",
    fontSize: 16,
    fontWeight: "700",
  },
  changeSubBtn: {
    backgroundColor: "#fff",
    paddingVertical: 16,
    borderRadius: 12,
    alignItems: "center",
    borderWidth: 2,
    borderColor: "#2299fb",
  },
  changeSubText: {
    color: "#2299fb",
    fontSize: 16,
    fontWeight: "700",
  },
  homeBtn: {
    backgroundColor: "#64748b",
    paddingVertical: 16,
    borderRadius: 12,
    alignItems: "center",
  },
  homeBtnText: {
    color: "#fff",
    fontSize: 16,
    fontWeight: "700",
  },
});