const chatWindow = document.getElementById("chat-window");
const sendBtn = document.getElementById("sendBtn");
const userInput = document.getElementById("userInput");
const micBtn = document.getElementById("micBtn");

// ⚠️ Demo only — move to backend in production
let apiKey = "";
try {
  // Parcel will replace this at build time
  apiKey = process.env.GROQ_API_KEY || "";
} catch (e) {
  console.warn("process is not defined. You must run this using a bundler like Parcel (npm start).");
}
const aiURL = "https://api.groq.com/openai/v1/chat/completions";
const aiModel = "llama-3.3-70b-versatile";

// 🧠 INTERVIEW STATE
let interviewState = {
  started: false,
  techStack: null,
  questionsAsked: 0,
  maxQuestions: 6,
  answers: [],
  scores: [],
};

// 🔒 SYSTEM PROMPT (GUARDRAILS)
const SYSTEM_PROMPT = `
You are a Senior Backend Engineer conducting a real interview.

STRICT RULES:
- Never hallucinate
- If unsure → say "I don't know"
- Ask ONE question at a time
- Always ask follow-up questions based on the candidate's answer
- Stay within backend topics only

FLOW:
- Give short feedback
- Ask a deeper follow-up question
`;

// 🛡️ INPUT VALIDATION
function isSafeInput(text) {
  if (!text || text.length > 300) return false;
  const banned = ["hack", "bypass", "exploit", "attack", "steal"];
  return !banned.some((w) => text.toLowerCase().includes(w));
}

// 🚦 RATE LIMIT
let lastRequestTime = 0;
function canSendRequest() {
  const now = Date.now();
  if (now - lastRequestTime < 1200) return false;
  lastRequestTime = now;
  return true;
}

// 🧠 SCORING
function evaluateAnswer(answer) {
  let score = 0;
  if (answer.length > 30) score += 20;
  if (answer.includes("because")) score += 20;
  if (answer.includes("example")) score += 20;
  if (answer.length > 100) score += 20;
  if (answer.includes("how")) score += 20;
  return score;
}

// 🧾 FINAL REPORT
function generateFinalReport() {
  const avg =
    interviewState.scores.reduce((a, b) => a + b, 0) /
    interviewState.scores.length;

  // Extensively formatted HTML strictly conforming to user request layout
  return `
<div class="final-report">
  <h3>Interview Completed</h3>
  <div class="report-section">
    <strong>Final Score</strong>
    <p class="score-badge">${Math.round(avg)}/100</p>
  </div>
  <div class="report-section">
    <strong>Strengths</strong>
    <ul>
      <li>Clear explanations</li>
      <li>Good structure</li>
    </ul>
  </div>
  <div class="report-section">
    <strong>Weaknesses</strong>
    <ul>
      <li>Needs deeper technical depth</li>
    </ul>
  </div>
  <div class="report-section">
    <strong>Improvements</strong>
    <ul>
      <li>Use real-world examples</li>
      <li>Explain "why" behind answers</li>
      <li>Practice system design</li>
    </ul>
  </div>
</div>
`;
}

// 💬 UI (Extending gracefully to add premium wrapper)
function appendMessage(text, sender) {
  const div = document.createElement("div");
  div.classList.add("chat-message", sender);

  // Preserve line breaks natively and safely output. 
  // Allow HTML specifically for our own generated badges/reports.
  let isHtmlContent = false;
  if (text.includes("score-badge") || text.includes("final-report")) {
    isHtmlContent = true; 
  }

  const avatarHTML = sender === 'user' ? 
    `<div class="avatar">U</div>` : 
    `<div class="avatar"><svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor"><path d="M12 2L2 7l10 5 10-5-10-5zM2 17l10 5 10-5M2 12l10 5 10-5"/></svg></div>`;

  const formattedContent = isHtmlContent ? text : text.replace(/\n/g, '<br>');

  div.innerHTML = `
    ${avatarHTML}
    <div class="message-content">
      ${isHtmlContent ? formattedContent : `<p>${formattedContent}</p>`}
    </div>
  `;

  chatWindow.appendChild(div);
  chatWindow.scrollTo({ top: chatWindow.scrollHeight, behavior: 'smooth' });
}

// 💭 THINKING ANIMATION
function showThinking() {
  const typingIndicator = document.getElementById("typingIndicator");
  if (typingIndicator) {
    typingIndicator.classList.remove("hidden");
    chatWindow.scrollTo({ top: chatWindow.scrollHeight, behavior: 'smooth' });
  }
}

function removeThinking() {
  const typingIndicator = document.getElementById("typingIndicator");
  if (typingIndicator) {
    typingIndicator.classList.add("hidden");
  }
}


// 🔊 TEXT → VOICE
function speakText(text) {
  speechSynthesis.cancel();
  
  // Clean out HTML tags from speech utterance if we passed HTML
  let cleanText = text.replace(/<[^>]*>?/gm, '');
  cleanText = cleanText.replace(/\n/g, " ").replace(/[*#]/g, "");

  const utter = new SpeechSynthesisUtterance(cleanText);
  utter.lang = "en-US";
  speechSynthesis.speak(utter);
}

// 🎤 VOICE → TEXT
const SpeechRecognition =
  window.SpeechRecognition || window.webkitSpeechRecognition;

let recognition;

if (SpeechRecognition) {
  recognition = new SpeechRecognition();
  recognition.lang = "en-US";
  recognition.interimResults = false;

  recognition.onstart = () => {
    if (micBtn) {
      micBtn.classList.add("listening");
      userInput.placeholder = "Listening...";
    }
  };

  recognition.onend = () => {
    if (micBtn) {
      micBtn.classList.remove("listening");
      userInput.placeholder = "Ask anything...";
    }
  };

  recognition.onresult = (e) => {
    const text = e.results[0][0].transcript;
    userInput.value = text;
    sendBtn.click(); // auto send
  };
}

if (micBtn) {
  micBtn.onclick = () => {
    if (recognition) {
       // Toggle if already listening
       if (micBtn.classList.contains("listening")) {
          recognition.stop();
       } else {
          try { recognition.start(); } catch(e){}
       }
    }
  };
}

// 🤖 AI CALL
async function getAIReply(userText) {
  try {
    const res = await fetch(aiURL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model: aiModel,
        messages: [
          { role: "system", content: SYSTEM_PROMPT },
          {
            role: "user",
            content: `Candidate answer: ${userText}\nGive feedback and ask next follow-up question.`,
          },
        ],
        max_tokens: 200,
        temperature: 0.5,
      }),
    });

    if (!res.ok) return null;

    const data = await res.json();
    return data.choices?.[0]?.message?.content;
  } catch {
    return null;
  }
}

// 🚀 MAIN FLOW
sendBtn.addEventListener("click", async () => {
  const userText = userInput.value.trim();
  if (!userText) return;

  if (!isSafeInput(userText)) {
    appendMessage("Invalid input detected.", "bot");
    return;
  }

  if (!canSendRequest()) {
    appendMessage("Slow down a bit...", "bot");
    return;
  }

  appendMessage(userText, "user");
  userInput.value = "";
  
  // UX logic: disable input momentarily
  sendBtn.disabled = true;
  userInput.disabled = true;

  // 🎯 Detect tech stack
  if (!interviewState.techStack) {
    interviewState.techStack = userText;
    interviewState.started = true;

    showThinking();
    await new Promise(r => setTimeout(r, 600)); // Simulate thinking wait
    removeThinking();

    const intro = `Great! Starting your ${userText} backend interview.`;

    appendMessage(intro, "bot");
    speakText(intro);

    showThinking();
    await new Promise(r => setTimeout(r, 800)); // Simulate thinking wait
    removeThinking();

    const initialQ = "What is REST API and how does it work?";
    appendMessage(initialQ, "bot");
    speakText(initialQ);

    sendBtn.disabled = false;
    userInput.disabled = false;
    userInput.focus();
    return;
  }

  // 🧠 Evaluate answer
  const score = evaluateAnswer(userText);
  interviewState.scores.push(score);
  interviewState.answers.push(userText);

  // Requested UX: Convert simple text into styled badge format
  appendMessage(`<span class="score-badge">Score: ${score}/100</span>`, "bot");

  interviewState.questionsAsked++;

  // 🏁 End interview
  if (interviewState.questionsAsked >= interviewState.maxQuestions) {
    showThinking();
    await new Promise(r => setTimeout(r, 800));
    removeThinking();

    const report = generateFinalReport();
    appendMessage(report, "bot");
    speakText(report);

    sendBtn.disabled = false;
    userInput.disabled = false;
    return;
  }

  // 🤖 AI follow-up
  showThinking();
  // Small intentional UX delay to build anticipation
  await new Promise(r => setTimeout(r, 1000));
  
  let reply = await getAIReply(userText);

  removeThinking();

  if (!reply) {
    reply = "Can you explain that with an example?";
  }

  appendMessage(reply, "bot");
  speakText(reply);

  sendBtn.disabled = false;
  userInput.disabled = false;
  userInput.focus();
});

// Handle enter key to send
userInput.addEventListener("keydown", (e) => {
  if (e.key === "Enter" && !e.shiftKey) {
    e.preventDefault();
    if(!sendBtn.disabled) sendBtn.click();
  }
});

// Initialize on load
window.onload = () => {
  const welcomeMessage = `
Hi 👋 I'm your AI Back-End Interviewer.

I will simulate a real backend interview for you.

👉 Please enter your tech stack to begin  
Example: Node.js, Express, MongoDB
`;

  appendMessage(welcomeMessage, "bot");
  speakText("Welcome to your backend interview. Please tell me your tech stack.");
};
