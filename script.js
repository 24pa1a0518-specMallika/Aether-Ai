const STORAGE_KEY = 'aether-study-state-v1';
const API_KEY_STORAGE = 'aether-gemini-api-key';
const GEMINI_MODELS = ['gemini-3.5-flash-lite', 'gemini-3-flash'];
const CREDIT_LIMIT = 10000;
const MAX_FILE_SIZE = 25 * 1024 * 1024;
const MAX_DOCUMENT_TEXT = 100000;
const firebaseConfig = {
    apiKey: 'AIzaSyACNizZIQm0xOHLBUeugW6IuJE1zUT9jbc',
    authDomain: 'aether-ai-7d082.firebaseapp.com',
    projectId: 'aether-ai-7d082',
    storageBucket: 'aether-ai-7d082.firebasestorage.app',
    messagingSenderId: '747066773395',
    appId: '1:747066773395:web:cc4a6be6023e8d2b6aa266',
    measurementId: 'G-NN1NGWK0LM'
};
firebase.initializeApp(firebaseConfig);
const auth = firebase.auth();
const db = firebase.firestore();

const createSubject = name => ({
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    name,
    documents: [],
    messages: [],
    quizzes: [],
    cardGrades: { easy: 0, hard: 0 },
    studyDates: [],
    dailyStudySeconds: {},
    studySeconds: 0,
    credits: CREDIT_LIMIT,
    flashcards: [],
    flashcardDecks: [],
    activeFlashcardDeckId: null,
    summary: '',
    summaryInput: ''
});

function createInitialState(profile = null) {
    const firstSubject = createSubject('Biology 101');
    return { subjects: [firstSubject], activeSubjectId: firstSubject.id, profile };
}

let firebaseUser = null;
let appState = createInitialState();
let activeStudyStartedAt = Date.now();
let toastTimer;
let cloudSaveTimer;
let cloudSaveQueue = Promise.resolve();
let authLoadVersion = 0;

function requireFirebase() {
    if (!auth || !db) throw new Error('Firebase authentication and Firestore could not be initialized.');
}

function userStorageKey(baseKey, uid = firebaseUser?.uid) {
    return uid ? `_${uid}_${baseKey}` : null;
}

function ensureFlashcardDecks(targetSubject) {
    targetSubject.flashcards = Array.isArray(targetSubject.flashcards) ? targetSubject.flashcards : [];
    targetSubject.flashcardDecks = Array.isArray(targetSubject.flashcardDecks) ? targetSubject.flashcardDecks : [];
    const knownDeckIds = new Set(targetSubject.flashcardDecks.map(deck => deck.id));
    const unassignedCards = targetSubject.flashcards.filter(card => !card.deckId);
    if (unassignedCards.length) {
        const deckId = `legacy-${targetSubject.id}`;
        let legacyDeck = targetSubject.flashcardDecks.find(deck => deck.id === deckId);
        if (!legacyDeck) {
            legacyDeck = {
                id: deckId,
                name: `${targetSubject.name}: Review`,
                sourceFileName: '',
                cardCount: 0,
                createdAt: new Date().toISOString()
            };
            targetSubject.flashcardDecks.unshift(legacyDeck);
        }
        unassignedCards.forEach(card => { card.deckId = deckId; });
        knownDeckIds.add(deckId);
    }
    targetSubject.flashcardDecks.forEach(deck => {
        deck.cardCount = targetSubject.flashcards.filter(card => card.deckId === deck.id).length;
    });
    if (!knownDeckIds.has(targetSubject.activeFlashcardDeckId)) {
        targetSubject.activeFlashcardDeckId = targetSubject.flashcardDecks[0]?.id || null;
    }
}

function loadCachedState(uid) {
    try {
        const key = userStorageKey(STORAGE_KEY, uid);
        const saved = JSON.parse(localStorage.getItem(key) || 'null');
        if (saved && Array.isArray(saved.subjects) && saved.subjects.length) {
            saved.subjects.forEach(ensureFlashcardDecks);
            return saved;
        }
    } catch (error) {
        console.error('Could not load this user’s local cache:', error);
    }
    return null;
}

function subject() {
    return appState.subjects.find(item => item.id === appState.activeSubjectId) || appState.subjects[0];
}

function profileForUser(user) {
    const name = user.displayName || user.email?.split('@')[0] || 'Learner';
    return { name, email: user.email || '' };
}

function refreshProfile(user) {
    const profile = profileForUser(user);
    appState.profile = profile;
    document.getElementById('user-display-name').textContent = profile.name;
    document.getElementById('user-display-email').textContent = profile.email;
    document.getElementById('user-display-avatar').textContent = profile.name.slice(0, 2).toUpperCase();
}

function normalizeItems(items) {
    return items.map((item, index) => {
        if (!item.id) item.id = `${Date.now()}-${index}-${Math.random().toString(36).slice(2, 8)}`;
        return item;
    });
}

async function syncCollection(uid, subjectId, collectionName, items) {
    const collectionRef = db.collection('users').doc(uid).collection('subjects').doc(subjectId).collection(collectionName);
    const existing = await collectionRef.get();
    const itemsById = new Map(normalizeItems(items).map(item => [item.id, item]));
    let batch = db.batch();
    let writes = 0;
    const commitIfFull = async () => {
        if (writes >= 20) {
            await batch.commit();
            batch = db.batch();
            writes = 0;
        }
    };

    for (const [id, item] of itemsById) {
        batch.set(collectionRef.doc(id), item);
        writes += 1;
        await commitIfFull();
    }
    for (const oldDoc of existing.docs) {
        if (!itemsById.has(oldDoc.id)) {
            batch.delete(oldDoc.ref);
            writes += 1;
            await commitIfFull();
        }
    }
    if (writes) await batch.commit();
}

async function persistUserState(uid, state) {
    if (firebaseUser?.uid !== uid) return;
    await db.collection('users').doc(uid).set({
        profile: state.profile,
        activeSubjectId: state.activeSubjectId,
        updatedAt: firebase.firestore.FieldValue.serverTimestamp()
    }, { merge: true });

    const subjectsRef = db.collection('users').doc(uid).collection('subjects');
    const existingSubjects = await subjectsRef.get();
    const activeIds = new Set(state.subjects.map(item => item.id));
    for (const oldSubject of existingSubjects.docs) {
        if (!activeIds.has(oldSubject.id)) {
            await Promise.all(['documents', 'messages', 'flashcards', 'quizzes']
                .map(name => syncCollection(uid, oldSubject.id, name, [])));
            await oldSubject.ref.delete();
        }
    }

    for (const item of state.subjects) {
        const documents = normalizeItems(item.documents || []);
        const messages = normalizeItems(item.messages || []);
        const flashcards = normalizeItems(item.flashcards || []);
        const quizzes = normalizeItems(item.quizzes || []);
        const { documents: _documents, messages: _messages, flashcards: _flashcards, quizzes: _quizzes, ...metadata } = item;
        await subjectsRef.doc(item.id).set(metadata);
        await Promise.all([
            syncCollection(uid, item.id, 'documents', documents),
            syncCollection(uid, item.id, 'messages', messages),
            syncCollection(uid, item.id, 'flashcards', flashcards),
            syncCollection(uid, item.id, 'quizzes', quizzes)
        ]);
    }
}

async function loadUserState(user) {
    const uid = user.uid;
    const userRef = db.collection('users').doc(uid);
    const rootSnapshot = await userRef.get();
    const subjectSnapshots = await userRef.collection('subjects').get();
    if (subjectSnapshots.empty) {
        return loadCachedState(uid) || createInitialState(profileForUser(user));
    }

    const subjects = await Promise.all(subjectSnapshots.docs.map(async snapshot => {
        const metadata = snapshot.data();
        const childNames = ['documents', 'messages', 'flashcards', 'quizzes'];
        const childSnapshots = await Promise.all(childNames.map(name =>
            userRef.collection('subjects').doc(snapshot.id).collection(name).get()
        ));
        const children = Object.fromEntries(childNames.map((name, index) => [
            name,
            childSnapshots[index].docs.map(child => ({ ...child.data(), id: child.id }))
        ]));
        return {
            ...createSubject(metadata.name || 'Subject'),
            ...metadata,
            id: snapshot.id,
            ...children,
            cardGrades: metadata.cardGrades || { easy: 0, hard: 0 },
            studyDates: metadata.studyDates || [],
            dailyStudySeconds: metadata.dailyStudySeconds || {},
            summary: metadata.summary || '',
            summaryInput: metadata.summaryInput || ''
        };
    }));
    subjects.forEach(ensureFlashcardDecks);
    const root = rootSnapshot.exists ? rootSnapshot.data() : {};
    const activeSubjectId = subjects.some(item => item.id === root.activeSubjectId)
        ? root.activeSubjectId
        : subjects[0].id;
    return { subjects, activeSubjectId, profile: profileForUser(user) };
}

function saveState() {
    if (!firebaseUser) return;
    const uid = firebaseUser.uid;
    const key = userStorageKey(STORAGE_KEY, uid);
    for (const item of appState.subjects) {
        ensureFlashcardDecks(item);
        normalizeItems(item.documents || []);
        normalizeItems(item.messages || []);
        normalizeItems(item.flashcards || []);
        normalizeItems(item.quizzes || []);
    }
    try {
        localStorage.setItem(key, JSON.stringify(appState));
    } catch (error) {
        console.error('Could not save study data:', error);
        showToast('Browser storage is full. Remove a large document and try again.');
    }
    const snapshot = JSON.parse(JSON.stringify(appState));
    clearTimeout(cloudSaveTimer);
    cloudSaveTimer = setTimeout(() => {
        queueCloudSave(uid, snapshot).catch(error => {
            console.error('Could not sync this user’s study data to Firestore:', error);
            showToast(`Cloud sync failed: ${error.message}`);
        });
    }, 500);
}

function queueCloudSave(uid, snapshot) {
    cloudSaveQueue = cloudSaveQueue.catch(() => undefined).then(() => persistUserState(uid, snapshot));
    return cloudSaveQueue;
}

async function flushCloudSave() {
    if (!firebaseUser) return;
    clearTimeout(cloudSaveTimer);
    const uid = firebaseUser.uid;
    const snapshot = JSON.parse(JSON.stringify(appState));
    await queueCloudSave(uid, snapshot);
}

async function activateUser(user) {
    const version = ++authLoadVersion;
    firebaseUser = user;
    refreshProfile(user);
    try {
        appState = await loadUserState(user);
        if (version !== authLoadVersion || firebaseUser?.uid !== user.uid) return;
        appState.profile = profileForUser(user);
        try {
            localStorage.setItem(userStorageKey(STORAGE_KEY, user.uid), JSON.stringify(appState));
        } catch (error) {
            console.error('Could not cache this user’s data in browser storage:', error);
            showToast('Browser cache is full; your account data remains in Firestore.');
        }
        switchView('dashboard-view');
        saveState();
    } catch (error) {
        if (version !== authLoadVersion || firebaseUser?.uid !== user.uid) return;
        console.error('Could not load this user’s Firestore data:', error);
        appState = loadCachedState(user.uid) || createInitialState(profileForUser(user));
        appState.profile = profileForUser(user);
        showToast(`Could not load cloud data; showing this user’s local cache. ${error.message}`);
        switchView('dashboard-view');
    }
}

function clearAuthenticatedState() {
    authLoadVersion += 1;
    clearTimeout(cloudSaveTimer);
    firebaseUser = null;
    appState = createInitialState();
    document.getElementById('user-display-name').textContent = 'Learner';
    document.getElementById('user-display-email').textContent = '';
    document.getElementById('user-display-avatar').textContent = 'LE';
    switchView('landing-view');
}

function showToast(message) {
    const toast = document.getElementById('app-toast');
    if (!toast) return;
    toast.textContent = message;
    toast.classList.remove('hidden');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toast.classList.add('hidden'), 4200);
}

function escapeHTML(value) {
    return String(value).replace(/[&<>'"]/g, char => ({
        '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;', '"': '&quot;'
    }[char]));
}

function formatText(text) {
    return escapeHTML(text)
        .replace(/^### (.+)$/gm, '<h4>$1</h4>')
        .replace(/^## (.+)$/gm, '<h4>$1</h4>')
        .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
        .replace(/`([^`]+)`/g, '<code>$1</code>')
        .replace(/^\s*[-*] (.+)$/gm, '<li>$1</li>')
        .replace(/(?:<li>.*<\/li>\n?)+/g, block => `<ul>${block}</ul>`)
        .replace(/\n/g, '<br>');
}

function renderIcons() {
    if (window.lucide) lucide.createIcons();
}

function openDialog(id) {
    const dialog = document.getElementById(id);
    if (dialog && !dialog.open) dialog.showModal();
}

function refreshCredits(targetSubject = subject()) {
    const remaining = targetSubject.credits;
    const usedPercent = Math.round(((CREDIT_LIMIT - remaining) / CREDIT_LIMIT) * 100);
    document.getElementById('token-count').textContent = remaining.toLocaleString();
    document.querySelector('.token-limit-widget .percent').textContent = `${usedPercent}% used`;
    document.querySelector('.token-progress-fill').style.width = `${usedPercent}%`;
}

function markStudyActivity(targetSubject = subject()) {
    const today = new Date().toISOString().slice(0, 10);
    const dates = targetSubject.studyDates;
    if (!dates.includes(today)) dates.push(today);
    saveState();
}

function getStudySource(messages) {
    const userMessage = [...messages].reverse().find(message => message.role === 'user')?.content || '';
    const documentMessage = messages.find(message => message.content.includes('Document:'));
    const documentMatch = documentMessage?.content.match(/Document:\s*([^\n]+)\n\n([\s\S]*)/);
    const rawMatch = userMessage.match(/from this material:\n\n([\s\S]*)$/i);
    const text = (documentMatch?.[2] || rawMatch?.[1] || '').trim();
    return {
        name: documentMatch?.[1] || 'your notes',
        text,
        sentences: text.split(/(?<=[.!?])\s+/).map(sentence => sentence.trim()).filter(sentence => sentence.length > 35)
    };
}

function getKeyTerms(text) {
    const words = text.toLowerCase().match(/[a-z][a-z-]{4,}/g) || [];
    const ignored = new Set(['about', 'after', 'again', 'being', 'between', 'could', 'first', 'from', 'have', 'their', 'there', 'these', 'those', 'through', 'using', 'which', 'where', 'while', 'would']);
    const counts = new Map();
    words.forEach(word => {
        if (!ignored.has(word)) counts.set(word, (counts.get(word) || 0) + 1);
    });
    return [...counts.keys()].sort((a, b) => counts.get(a) - counts.get(b) || b.length - a.length);
}

function localSummary(source, length) {
    const sentences = source.sentences;
    if (!sentences.length) throw new Error('Add more source text so the local study helper can summarize it.');
    const frequencies = new Map();
    sentences.join(' ').toLowerCase().match(/[a-z][a-z-]{3,}/g)?.forEach(word => frequencies.set(word, (frequencies.get(word) || 0) + 1));
    const limit = /short/i.test(length) ? 3 : /long/i.test(length) ? 8 : 5;
    const chosen = sentences.map((text, index) => ({
        text,
        index,
        score: (text.toLowerCase().match(/[a-z][a-z-]{3,}/g) || []).reduce((total, word) => total + 1 / (frequencies.get(word) || 1), 0)
    })).sort((a, b) => b.score - a.score).slice(0, limit).sort((a, b) => a.index - b.index);
    return `## Local summary of ${source.name}\n\n### Key points\n${chosen.map(item => `- ${item.text}`).join('\n')}`;
}

function localQuiz(messages, source) {
    if (!source.sentences.length) throw new Error('Upload a document with readable text before generating a local quiz.');
    const lastPrompt = [...messages].reverse().find(message => message.role === 'user')?.content || '';
    const requestedCount = Number(lastPrompt.match(/\bWrite\s+(\d+)/i)?.[1]) || 5;
    const trueFalse = /true\/false/i.test(lastPrompt);
    const terms = getKeyTerms(source.text);
    const candidates = source.sentences.map(sentence => ({
        sentence,
        term: terms.find(term => sentence.toLowerCase().includes(term))
    })).filter(item => item.term);
    const items = (candidates.length ? candidates : source.sentences.map(sentence => ({ sentence, term: sentence.split(/\s+/)[0] }))).slice(0, requestedCount);
    return JSON.stringify({
        questions: items.map((item, index) => {
            if (trueFalse) {
                return {
                    q: `True or false: ${item.sentence}`,
                    options: ['True', 'False'],
                    correctIndex: 0,
                    feedback: 'This statement is taken directly from your uploaded notes.'
                };
            }
            const distractors = source.sentences.filter(sentence => sentence !== item.sentence && !sentence.toLowerCase().includes(item.term)).slice(0, 3);
            const options = [item.sentence, `The source does not mention ${item.term}.`, ...distractors].slice(0, 4);
            return {
                q: `Which statement from your notes mentions “${item.term}”?`,
                options,
                correctIndex: 0,
                feedback: 'The correct choice is quoted from your uploaded notes.'
            };
        })
    });
}

function localFlashcards(source) {
    if (!source.sentences.length) throw new Error('Upload a document with readable text before creating flashcards.');
    const terms = getKeyTerms(source.text);
    const cards = [];
    for (const term of terms) {
        const definition = source.sentences.find(sentence => sentence.toLowerCase().includes(term));
        if (definition) cards.push({ term: term.charAt(0).toUpperCase() + term.slice(1), definition });
        if (cards.length === 12) break;
    }
    if (!cards.length) cards.push({ term: 'Main idea', definition: source.sentences[0] });
    return JSON.stringify({ cards });
}

function localTutorReply(messages, source) {
    if (!source.sentences.length) return 'Local study mode is ready. Upload a PDF, DOCX, or TXT document with readable text and I can answer from its contents.';
    const query = [...messages].reverse().find(message => message.role === 'user')?.content || '';
    if (/summar|key concepts|overview/i.test(query)) return localSummary(source, 'Medium');
    const terms = getKeyTerms(query);
    const ranked = source.sentences.map(sentence => ({
        sentence,
        score: terms.reduce((score, term) => score + (sentence.toLowerCase().includes(term) ? 1 : 0), 0)
    })).filter(item => item.score > 0).sort((a, b) => b.score - a.score).slice(0, 3);
    if (!ranked.length) return `I couldn’t find “${query}” in ${source.name}. Try asking about a term from the document or use the summary and quiz tools.`;
    return `Local study mode — relevant passages from ${source.name}:\n\n${ranked.map(item => `- ${item.sentence}`).join('\n')}\n\nThese are extracted from your notes, not a Gemini-generated explanation.`;
}

function localStudyResponse(messages) {
    const system = messages.find(message => message.role === 'system')?.content || '';
    const source = getStudySource(messages);
    if (system.includes('Create a fair quiz')) return localQuiz(messages, source);
    if (system.includes('active-recall flashcards')) return localFlashcards(source);
    if (system.includes('Summarize the supplied study material')) {
        const length = messages.find(message => message.role === 'user')?.content.match(/Create a (.+?) study summary/i)?.[1] || 'Medium';
        return localSummary(source, length);
    }
    return localTutorReply(messages, source);
}

function extractJsonArray(text, propertyName) {
    const cleaned = String(text).replace(/```(?:json)?/gi, '').replace(/```/g, '').trim();
    try {
        const parsed = JSON.parse(cleaned);
        if (Array.isArray(parsed)) return parsed;
        if (propertyName && Array.isArray(parsed[propertyName])) return parsed[propertyName];
    } catch {
        // Continue by extracting a complete array or recovering complete objects below.
    }

    const propertyMatch = propertyName
        ? cleaned.match(new RegExp(`["']?${propertyName}["']?\\s*:\\s*\\[`))
        : null;
    const start = propertyMatch ? cleaned.indexOf('[', propertyMatch.index) : cleaned.indexOf('[');
    if (start < 0) throw new Error(`The AI response did not contain a ${propertyName || ''} JSON array.`);

    let depth = 0;
    let inString = false;
    let escaped = false;
    for (let index = start; index < cleaned.length; index += 1) {
        const char = cleaned[index];
        if (inString) {
            if (escaped) escaped = false;
            else if (char === '\\') escaped = true;
            else if (char === '"') inString = false;
            continue;
        }
        if (char === '"') inString = true;
        else if (char === '[') depth += 1;
        else if (char === ']') {
            depth -= 1;
            if (depth === 0) {
                try {
                    const parsed = JSON.parse(cleaned.slice(start, index + 1));
                    if (Array.isArray(parsed)) return parsed;
                } catch {
                    break;
                }
            }
        }
    }

    const recoverable = [];
    let objectStart = -1;
    let objectDepth = 0;
    inString = false;
    escaped = false;
    for (let index = start + 1; index < cleaned.length; index += 1) {
        const char = cleaned[index];
        if (inString) {
            if (escaped) escaped = false;
            else if (char === '\\') escaped = true;
            else if (char === '"') inString = false;
            continue;
        }
        if (char === '"') inString = true;
        else if (char === '{') {
            if (objectDepth === 0) objectStart = index;
            objectDepth += 1;
        } else if (char === '}' && objectDepth > 0) {
            objectDepth -= 1;
            if (objectDepth === 0) {
                try {
                    const item = JSON.parse(cleaned.slice(objectStart, index + 1));
                    if (item && typeof item === 'object' && !Array.isArray(item)) recoverable.push(item);
                } catch {
                    // Skip malformed entries and keep any complete valid items.
                }
            }
        }
    }
    if (recoverable.length) return recoverable;
    throw new Error('The AI response was truncated or contained invalid JSON. Try generating it again.');
}

async function requestGemini(prompt, key, expectJson = false) {
    let lastRetryError;
    for (const model of GEMINI_MODELS) {
        const body = {
            contents: [{ parts: [{ text: prompt }] }]
        };
        if (expectJson) {
            body.generationConfig = {
                maxOutputTokens: 4096,
                responseMimeType: 'application/json'
            };
        }
        const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(key)}`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(body)
        });
        const data = await response.json().catch(() => ({}));
        if (response.status === 429 || response.status === 503) {
            lastRetryError = data.error?.message || `Gemini ${model} is busy (${response.status}).`;
            continue;
        }
        if (!response.ok) {
            throw new Error(data.error?.message || `Gemini request failed (${response.status}). Check your key and API access.`);
        }
        const text = data.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
        if (!text) throw new Error(`Gemini ${model} returned an empty response.`);
        return text;
    }
    throw new Error(lastRetryError || 'All configured Gemini models are unavailable. Try again later.');
}

async function requestAI(messages, cost, options = {}) {
    const activeSubject = options.targetSubject || subject();
    const apiKeyStorageKey = userStorageKey(API_KEY_STORAGE);
    const key = apiKeyStorageKey ? localStorage.getItem(apiKeyStorageKey) : null;
    if (activeSubject.credits < cost) throw new Error('You are out of local AI credits. Upgrade your provider plan to continue.');

    let answer;
    if (key) {
        const prompt = messages.map(message => {
            const speaker = message.role === 'system' ? 'Instructions' : message.role === 'assistant' ? 'Tutor' : 'Learner';
            return `${speaker}:\n${message.content}`;
        }).join('\n\n');
        answer = await requestGemini(prompt, key, options.expectJson === true);
    } else {
        answer = localStudyResponse(messages);
    }
    if (!answer) throw new Error('The AI provider returned an empty response.');
    activeSubject.credits = Math.max(0, activeSubject.credits - cost);
    const today = new Date().toISOString().slice(0, 10);
    if (!activeSubject.studyDates.includes(today)) activeSubject.studyDates.push(today);
    refreshCredits(activeSubject);
    saveState();
    return answer;
}

function documentContext(doc = subject().documents[0]) {
    if (!doc) throw new Error('Upload a study document first to use this tool.');
    return `Document: ${doc.name}\n\n${doc.text.slice(0, 12000)}`;
}

function renderChat() {
    const stream = document.getElementById('chat-messages-stream');
    const messages = subject().messages;
    stream.replaceChildren();
    if (!messages.length) {
        const welcome = document.createElement('div');
        welcome.className = 'message system-msg';
        welcome.innerHTML = `<div class="msg-avatar"><i data-lucide="sparkles"></i></div><div class="msg-content"><p><strong>Welcome to your Aether AI workspace!</strong> Upload a study document to use the local study tools right away. Add an optional Gemini API key for model-generated answers.</p><div class="quick-prompts"><button class="q-prompt-btn">Summarize my active document</button><button class="q-prompt-btn">What are the key concepts?</button><button class="q-prompt-btn">Quiz me on this material</button></div></div>`;
        stream.appendChild(welcome);
    } else {
        messages.forEach(message => {
            const node = document.createElement('div');
            node.className = `message ${message.role === 'user' ? 'user-msg' : 'system-msg'}`;
            node.innerHTML = `<div class="msg-avatar"><i data-lucide="${message.role === 'user' ? 'user' : 'bot'}"></i></div><div class="msg-content"><p>${formatText(message.content)}</p></div>`;
            stream.appendChild(node);
        });
    }
    stream.scrollTop = stream.scrollHeight;
    renderIcons();
}

async function sendChatMessage(text) {
    const current = subject();
    current.messages.push({ role: 'user', content: text });
    saveState();
    renderChat();
    const stream = document.getElementById('chat-messages-stream');
    const typing = document.createElement('div');
    typing.className = 'message system-msg temp-typing';
    typing.innerHTML = '<div class="msg-avatar"><i data-lucide="bot"></i></div><div class="msg-content"><div class="spinner" style="width: 18px;height:18px"></div></div>';
    stream.appendChild(typing);
    stream.scrollTop = stream.scrollHeight;
    const sendButton = document.getElementById('chat-send-btn');
    sendButton.disabled = true;
    try {
        const context = current.documents.length ? documentContext() : 'No document is uploaded yet. Do not invent document content; invite the learner to upload one.';
        const history = current.messages.slice(-10).map(item => ({ role: item.role, content: item.content }));
        const answer = await requestAI([
            { role: 'system', content: `You are a helpful study tutor. Ground answers in the uploaded material; clearly say when the answer is not in it. Keep explanations useful and concise.\n\n${context}` },
            ...history
        ], 100);
        current.messages.push({ role: 'assistant', content: answer });
    } catch (error) {
        current.messages.push({ role: 'assistant', content: `I couldn’t complete that request: ${error.message}` });
        showToast(error.message);
    } finally {
        sendButton.disabled = false;
        saveState();
        renderChat();
    }
}

async function extractDocumentText(file) {
    const ext = file.name.split('.').pop().toLowerCase();
    if (ext === 'txt' || ext === 'md') return file.text();
    if (ext === 'docx') {
        if (!window.mammoth) throw new Error('DOCX parser did not load. Check your internet connection and reload.');
        return (await mammoth.extractRawText({ arrayBuffer: await file.arrayBuffer() })).value;
    }
    if (ext === 'pdf') {
        if (!window.pdfjsLib) throw new Error('PDF.js did not load. Check your internet connection and reload.');
        pdfjsLib.GlobalWorkerOptions.workerSrc = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
        const pdf = await pdfjsLib.getDocument({ data: await file.arrayBuffer() }).promise;
        const pages = [];
        for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber += 1) {
            const page = await pdf.getPage(pageNumber);
            const content = await page.getTextContent();
            pages.push(content.items.map(item => item.str).join(' '));
            const percent = Math.round((pageNumber / pdf.numPages) * 100);
            document.getElementById('upload-progress-fill').style.width = `${percent}%`;
            document.getElementById('upload-percent').textContent = `${percent}%`;
            document.getElementById('upload-status-text').textContent = `Reading page ${pageNumber} of ${pdf.numPages}…`;
        }
        return pages.join('\n\n');
    }
    throw new Error('Please choose a PDF, DOCX, TXT, or Markdown file.');
}

function updateDocumentSelects() {
    const docs = subject().documents;
    const summarySelect = document.getElementById('summarizer-doc-select');
    const quizSelect = document.getElementById('quiz-doc-select');
    summarySelect.replaceChildren();
    quizSelect.replaceChildren();
    docs.forEach(doc => {
        summarySelect.add(new Option(doc.name, doc.id));
        quizSelect.add(new Option(doc.name, doc.id));
    });
    if (!docs.length) {
        summarySelect.add(new Option('No documents uploaded', ''));
        quizSelect.add(new Option('No documents uploaded', ''));
    } else {
        summarySelect.value = subject().activeDocumentId || docs[0].id;
        quizSelect.value = subject().activeDocumentId || docs[0].id;
    }
}

function renderDocuments() {
    const list = document.getElementById('library-list-el');
    const docs = subject().documents;
    list.replaceChildren();
    docs.forEach(doc => {
        const node = document.createElement('div');
        node.className = `document-item${doc.id === subject().activeDocumentId ? ' active-document' : ''}`;
        node.innerHTML = `<div class="doc-icon"><i data-lucide="file-text"></i></div><div class="doc-details"><h5 class="doc-name" title="${escapeHTML(doc.name)}">${escapeHTML(doc.name)}</h5><span class="doc-meta">${(doc.size / 1048576).toFixed(1)} MB • ${doc.text.length.toLocaleString()} characters${doc.truncated ? ' • text clipped to fit browser storage' : ''}</span></div><button class="doc-action-btn delete-doc" type="button" title="Remove Document" aria-label="Remove ${escapeHTML(doc.name)}"><i data-lucide="x"></i></button>`;
        node.querySelector('.doc-details').addEventListener('click', () => {
            subject().activeDocumentId = doc.id;
            saveState();
            renderDocuments();
        });
        node.querySelector('.delete-doc').addEventListener('click', () => {
            const current = subject();
            current.documents = current.documents.filter(item => item.id !== doc.id);
            if (current.activeDocumentId === doc.id) current.activeDocumentId = current.documents[0]?.id || null;
            saveState();
            renderDocuments();
            showToast('Document removed from this subject.');
        });
        list.appendChild(node);
    });
    document.getElementById('library-count').textContent = `${docs.length} file${docs.length === 1 ? '' : 's'} loaded`;
    updateDocumentSelects();
    renderIcons();
}

function renderSavedSummary() {
    const saved = subject();
    const textarea = document.getElementById('summarizer-textarea');
    const result = document.getElementById('summary-markdown');
    const empty = document.querySelector('.summary-empty-state');
    if (!textarea || !result || !empty) return;
    textarea.value = saved.summaryInput || '';
    result.innerHTML = saved.summary ? formatText(saved.summary) : '';
    result.classList.toggle('hidden', !saved.summary);
    empty.classList.toggle('hidden', Boolean(saved.summary));
}

async function handleUploadedFile(file) {
    if (!file) return;
    const targetSubject = subject();
    if (file.size > MAX_FILE_SIZE) {
        showToast('Files must be 25 MB or smaller.');
        return;
    }
    const dropzone = document.getElementById('upload-dropzone');
    const progressCard = document.getElementById('upload-progress-card');
    const fileInput = document.getElementById('dropzone-file-input');
    dropzone.classList.add('hidden');
    progressCard.classList.remove('hidden');
    document.getElementById('uploading-file-name').textContent = file.name;
    document.getElementById('upload-status-text').textContent = 'Reading document…';
    document.getElementById('upload-progress-fill').style.width = '5%';
    document.getElementById('upload-percent').textContent = '5%';
    try {
        const extracted = (await extractDocumentText(file)).trim();
        if (!extracted) throw new Error('No selectable text was found. Scanned PDFs need OCR before they can be used.');
        const doc = {
            id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
            name: file.name,
            size: file.size,
            text: extracted.slice(0, MAX_DOCUMENT_TEXT),
            truncated: extracted.length > MAX_DOCUMENT_TEXT
        };
        targetSubject.documents.unshift(doc);
        targetSubject.activeDocumentId = doc.id;
        saveState();
        document.getElementById('upload-progress-fill').style.width = '100%';
        document.getElementById('upload-percent').textContent = '100%';
        document.getElementById('upload-status-text').textContent = 'Document ready';
        if (subject() === targetSubject) renderDocuments();
        markStudyActivity(targetSubject);
        showToast(`${file.name} is ready to study.`);
    } catch (error) {
        showToast(error.message);
    } finally {
        setTimeout(() => {
            progressCard.classList.add('hidden');
            dropzone.classList.remove('hidden');
            fileInput.value = '';
            document.getElementById('chat-file-attach').value = '';
        }, 450);
    }
}

function initUpload() {
    const dropzone = document.getElementById('upload-dropzone');
    const input = document.getElementById('dropzone-file-input');
    dropzone.addEventListener('click', event => {
        if (!event.target.closest('input')) input.click();
    });
    input.addEventListener('change', () => handleUploadedFile(input.files[0]));
    document.getElementById('chat-attach-btn').addEventListener('click', () => document.getElementById('chat-file-attach').click());
    document.getElementById('chat-file-attach').addEventListener('change', event => handleUploadedFile(event.target.files[0]));
    ['dragenter', 'dragover'].forEach(name => dropzone.addEventListener(name, event => {
        event.preventDefault();
        dropzone.classList.add('drag-over');
    }));
    ['dragleave', 'drop'].forEach(name => dropzone.addEventListener(name, event => {
        event.preventDefault();
        dropzone.classList.remove('drag-over');
    }));
    dropzone.addEventListener('drop', event => handleUploadedFile(event.dataTransfer.files[0]));
}

function initChat() {
    const form = document.getElementById('chat-input-form');
    const textbox = document.getElementById('chat-textbox');
    form.addEventListener('submit', event => {
        event.preventDefault();
        const text = textbox.value.trim();
        if (!text) return;
        textbox.value = '';
        textbox.style.height = 'auto';
        sendChatMessage(text);
    });
    textbox.addEventListener('input', () => {
        textbox.style.height = 'auto';
        textbox.style.height = `${textbox.scrollHeight}px`;
    });
    document.getElementById('chat-messages-stream').addEventListener('click', event => {
        const chip = event.target.closest('.q-prompt-btn');
        if (chip) sendChatMessage(chip.textContent.trim());
    });
    document.getElementById('clear-chat-btn').addEventListener('click', () => {
        subject().messages = [];
        saveState();
        renderChat();
    });
}

function initSummarizer() {
    const rawButton = document.getElementById('src-text-btn');
    const docButton = document.getElementById('src-doc-btn');
    const rawContainer = document.getElementById('summarizer-text-container');
    const docContainer = document.getElementById('summarizer-doc-container');
    let source = 'text';
    rawButton.addEventListener('click', () => {
        source = 'text';
        rawButton.classList.add('active');
        docButton.classList.remove('active');
        rawContainer.classList.remove('hidden');
        docContainer.classList.add('hidden');
    });
    docButton.addEventListener('click', () => {
        source = 'doc';
        docButton.classList.add('active');
        rawButton.classList.remove('active');
        docContainer.classList.remove('hidden');
        rawContainer.classList.add('hidden');
    });
    document.getElementById('summarizer-textarea').addEventListener('change', event => {
        subject().summaryInput = event.target.value;
        saveState();
    });
    renderSavedSummary();
    document.getElementById('summary-length-slider').addEventListener('input', event => {
        document.getElementById('summary-length-val').textContent = ['Short', 'Medium', 'Long / In-depth'][Number(event.target.value) - 1];
    });
    document.getElementById('generate-summary-btn').addEventListener('click', async event => {
        const button = event.currentTarget;
        const result = document.getElementById('summary-markdown');
        const empty = document.querySelector('.summary-empty-state');
        const loading = document.getElementById('summary-loading');
        const text = document.getElementById('summarizer-textarea').value.trim();
        const targetSubject = subject();
        const selectedDoc = targetSubject.documents.find(doc => doc.id === document.getElementById('summarizer-doc-select').value);
        if (source === 'text' && text.length < 20) return showToast('Enter at least 20 characters of study notes.');
        if (source === 'doc' && !selectedDoc) return showToast('Upload or select a document first.');
        button.disabled = true;
        empty.classList.add('hidden');
        result.classList.add('hidden');
        loading.classList.remove('hidden');
        try {
            const material = source === 'doc' ? documentContext(selectedDoc) : text.slice(0, 12000);
            const length = document.getElementById('summary-length-val').textContent;
            const answer = await requestAI([
                { role: 'system', content: 'Summarize the supplied study material accurately. Use headings, key takeaways, and important terms. Do not add facts not supported by the source.' },
                { role: 'user', content: `Create a ${length.toLowerCase()} study summary from this material:\n\n${material}` }
            ], 250);
            targetSubject.summary = answer;
            saveState();
            if (subject() === targetSubject) {
                result.innerHTML = formatText(answer);
                result.classList.remove('hidden');
            }
        } catch (error) {
            empty.classList.remove('hidden');
            showToast(error.message);
        } finally {
            loading.classList.add('hidden');
            button.disabled = false;
        }
    });
    document.getElementById('copy-summary-btn').addEventListener('click', async () => {
        const result = document.getElementById('summary-markdown');
        if (result.classList.contains('hidden') || !result.textContent.trim()) return showToast('Generate a summary before copying.');
        try {
            await navigator.clipboard.writeText(result.innerText);
            showToast('Summary copied.');
        } catch (error) {
            showToast('Clipboard access was denied by the browser.');
        }
    });
}

function getQuizMaterial() {
    const id = document.getElementById('quiz-doc-select').value;
    const selected = subject().documents.find(doc => doc.id === id);
    if (!selected) throw new Error('Upload a document before generating a quiz.');
    return documentContext(selected);
}

function initQuiz() {
    let questions = [];
    let answers = [];
    let index = 0;
    let quizSubject = subject();
    const empty = document.getElementById('quiz-empty-state');
    const loading = document.getElementById('quiz-loading');
    const play = document.getElementById('quiz-active-play');
    const results = document.getElementById('quiz-results');

    document.getElementById('btn-generate-quiz').addEventListener('click', async event => {
        const button = event.currentTarget;
        quizSubject = subject();
        let context;
        try {
            context = getQuizMaterial();
        } catch (error) {
            showToast(error.message);
            return;
        }
        button.disabled = true;
        empty.classList.add('hidden');
        play.classList.add('hidden');
        results.classList.add('hidden');
        loading.classList.remove('hidden');
        const count = Number(document.getElementById('quiz-qty').value) || 5;
        const type = document.querySelector('input[name="quiz-type"]:checked').value;
        const topic = document.getElementById('quiz-topic-input').value.trim() || 'the key concepts';
        try {
            const answer = await requestAI([
                { role: 'system', content: 'Create a fair quiz using only the supplied document. Return only a JSON array of objects with fields q, options, correctIndex, and feedback. Use exactly 2 options for true/false quizzes, otherwise 4. correctIndex is zero-based.' },
                { role: 'user', content: `Write ${count} ${type === 'tf' ? 'true/false' : 'multiple-choice'} questions about ${topic} from this source:\n\n${context}` }
            ], 300, { expectJson: true });
            const parsedQuestions = extractJsonArray(answer, 'questions');
            if (!parsedQuestions.length) throw new Error('The AI returned no quiz questions. Try again.');
            questions = parsedQuestions.slice(0, count).map(question => {
                if (!question.q || !Array.isArray(question.options) || !Number.isInteger(question.correctIndex) || !question.options[question.correctIndex]) {
                    throw new Error('The AI returned an invalid question format. Try again.');
                }
                return question;
            });
            answers = new Array(questions.length).fill(null);
            index = 0;
            loading.classList.add('hidden');
            play.classList.remove('hidden');
            renderQuestion();
        } catch (error) {
            loading.classList.add('hidden');
            empty.classList.remove('hidden');
            showToast(error.message);
        } finally {
            button.disabled = false;
        }
    });

    function renderQuestion() {
        const question = questions[index];
        document.getElementById('quiz-q-counter').textContent = `Question ${index + 1} of ${questions.length}`;
        document.getElementById('quiz-progress-fill').style.width = `${((index + 1) / questions.length) * 100}%`;
        document.getElementById('quiz-question-text').textContent = question.q;
        const options = document.getElementById('quiz-options-list');
        options.replaceChildren();
        question.options.forEach((value, optionIndex) => {
            const button = document.createElement('button');
            button.className = 'quiz-option';
            button.textContent = value;
            if (answers[index] !== null) {
                button.disabled = true;
                if (optionIndex === question.correctIndex) button.classList.add('correct');
                else if (optionIndex === answers[index]) button.classList.add('incorrect');
            } else {
                button.addEventListener('click', () => {
                    answers[index] = optionIndex;
                    renderQuestion();
                });
            }
            options.appendChild(button);
        });
        document.getElementById('quiz-btn-prev').disabled = index === 0;
        document.getElementById('quiz-btn-next').innerHTML = index === questions.length - 1 ? 'Finish Test <i data-lucide="check"></i>' : 'Next Question <i data-lucide="chevron-right"></i>';
        renderIcons();
    }

    document.getElementById('quiz-btn-next').addEventListener('click', () => {
        if (answers[index] === null) return showToast('Choose an answer before continuing.');
        if (index < questions.length - 1) {
            index += 1;
            renderQuestion();
        } else finishQuiz();
    });
    document.getElementById('quiz-btn-prev').addEventListener('click', () => {
        if (index > 0) {
            index -= 1;
            renderQuestion();
        }
    });
    function finishQuiz() {
        const score = questions.reduce((total, question, questionIndex) => total + (answers[questionIndex] === question.correctIndex ? 1 : 0), 0);
        const percent = Math.round(score / questions.length * 100);
        document.getElementById('results-score').textContent = score;
        document.getElementById('results-total').textContent = questions.length;
        document.getElementById('results-percentage').textContent = `${percent}% Mastery`;
        document.getElementById('results-feedback').textContent = percent >= 80 ? 'Excellent work. Review any questions you missed and keep it up.' : percent >= 50 ? 'Good progress. Review the source notes and try again.' : 'Keep practicing. Revisit the document and generate another quiz.';
        quizSubject.quizzes.push({ score, total: questions.length, date: new Date().toISOString() });
        markStudyActivity(quizSubject);
        play.classList.add('hidden');
        results.classList.remove('hidden');
        refreshAnalytics();
    }
    document.getElementById('quiz-btn-retry').addEventListener('click', () => {
        answers = new Array(questions.length).fill(null);
        index = 0;
        results.classList.add('hidden');
        play.classList.remove('hidden');
        renderQuestion();
    });
    document.getElementById('quiz-btn-back-settings').addEventListener('click', () => {
        results.classList.add('hidden');
        empty.classList.remove('hidden');
    });
}

function activeFlashcardDeck(targetSubject = subject()) {
    ensureFlashcardDecks(targetSubject);
    return targetSubject.flashcardDecks.find(deck => deck.id === targetSubject.activeFlashcardDeckId) || null;
}

function activeFlashcardCards(targetSubject = subject()) {
    const deck = activeFlashcardDeck(targetSubject);
    return deck ? targetSubject.flashcards.filter(card => card.deckId === deck.id) : [];
}

function addFlashcardDeck(targetSubject, sourceDocument, cards) {
    ensureFlashcardDecks(targetSubject);
    const deckId = `deck-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const fileLabel = sourceDocument.name.replace(/\.[^.]+$/, '');
    const baseName = `${targetSubject.name}: ${fileLabel || 'Study notes'}`;
    let deckName = baseName;
    let duplicateNumber = 2;
    while (targetSubject.flashcardDecks.some(deck => deck.name === deckName)) {
        deckName = `${baseName} (${duplicateNumber})`;
        duplicateNumber += 1;
    }
    const deck = {
        id: deckId,
        name: deckName,
        sourceDocumentId: sourceDocument.id,
        sourceFileName: sourceDocument.name,
        cardCount: cards.length,
        createdAt: new Date().toISOString()
    };
    targetSubject.flashcardDecks.unshift(deck);
    targetSubject.flashcards.push(...cards.map((item, index) => ({
        id: `${deckId}-${index + 1}`,
        deckId,
        term: String(item.term).trim(),
        definition: String(item.definition).trim()
    })));
    targetSubject.activeFlashcardDeckId = deckId;
    window.aetherCardIndex = 0;
    saveState();
    markStudyActivity(targetSubject);
    if (subject() === targetSubject) renderFlashcards();
    return deck;
}

function renderFlashcards() {
    const current = subject();
    ensureFlashcardDecks(current);
    const list = document.getElementById('deck-items-list');
    const flashcard = document.getElementById('flashcard-interactive-el');
    const deck = activeFlashcardDeck(current);
    const cards = activeFlashcardCards(current);
    list.replaceChildren();

    if (!current.flashcardDecks.length) {
        const empty = document.createElement('p');
        empty.className = 'flashcards-empty';
        empty.textContent = 'Upload a document to create your first deck.';
        list.appendChild(empty);
    } else {
        current.flashcardDecks.forEach(item => {
            const deckItem = document.createElement('div');
            deckItem.className = `deck-item${item.id === current.activeFlashcardDeckId ? ' active' : ''}`;
            deckItem.setAttribute('role', 'button');
            deckItem.tabIndex = 0;
            deckItem.innerHTML = `<div class="deck-icon"><i data-lucide="layers"></i></div><div class="deck-info"><h4 class="deck-name">${escapeHTML(item.name)}</h4><span class="deck-count-lbl">${item.cardCount} card${item.cardCount === 1 ? '' : 's'} • Active Recall</span></div><div class="deck-arrow"><i data-lucide="chevron-right"></i></div>`;
            const selectDeck = () => {
                current.activeFlashcardDeckId = item.id;
                window.aetherCardIndex = 0;
                saveState();
                renderFlashcards();
            };
            deckItem.addEventListener('click', selectDeck);
            deckItem.addEventListener('keydown', event => {
                if (event.key === 'Enter' || event.key === ' ') {
                    event.preventDefault();
                    selectDeck();
                }
            });
            list.appendChild(deckItem);
        });
    }

    const isUploadPlaceholder = cards.length === 0;
    flashcard.classList.toggle('upload-placeholder', isUploadPlaceholder);
    if (isUploadPlaceholder) {
        flashcard.setAttribute('role', 'button');
        flashcard.tabIndex = 0;
        flashcard.setAttribute('aria-label', 'Upload a document to generate flashcards');
        document.querySelector('.card-side.front .card-side-tag').textContent = 'CREATE A DECK';
        document.querySelector('.card-side.front .card-main-text').textContent = 'Upload to generate flashcards';
        document.querySelector('.card-side.front .card-action-hint').innerHTML = '<i data-lucide="upload"></i> Click to choose a document';
        document.querySelector('.card-side.back .card-side-tag').textContent = 'SUPPORTED FILES';
        document.querySelector('.card-side.back .card-main-text').textContent = 'Choose a PDF, TXT, Markdown, or DOCX file for this subject.';
        document.querySelector('.card-side.back .card-action-hint').innerHTML = '<i data-lucide="upload"></i> Click to choose a document';
        document.getElementById('player-deck-title').textContent = deck?.name || 'No deck yet';
        document.getElementById('player-progress-label').textContent = '0 cards';
        document.getElementById('flashcard-interactive-el').classList.remove('flipped');
        document.getElementById('fcard-stat-easy').textContent = current.cardGrades.easy;
        document.getElementById('fcard-stat-again').textContent = current.cardGrades.hard;
    } else {
        flashcard.removeAttribute('role');
        flashcard.removeAttribute('tabindex');
        flashcard.removeAttribute('aria-label');
        document.querySelector('.card-side.front .card-side-tag').textContent = 'QUESTION / TERM';
        document.querySelector('.card-side.front .card-action-hint').innerHTML = '<i data-lucide="refresh-cw"></i> Click to reveal definition';
        document.querySelector('.card-side.back .card-side-tag').textContent = 'ANSWER / EXPLANATION';
        document.querySelector('.card-side.back .card-action-hint').innerHTML = '<i data-lucide="refresh-cw"></i> Click to view term';
        renderCardAt(window.aetherCardIndex || 0);
    }
    renderIcons();
}

function renderCardAt(index) {
    const current = subject();
    const cards = activeFlashcardCards(current);
    if (!cards.length) return;
    window.aetherCardIndex = (index + cards.length) % cards.length;
    const card = cards[window.aetherCardIndex];
    document.getElementById('player-deck-title').textContent = activeFlashcardDeck(current)?.name || 'Flashcards';
    document.getElementById('player-progress-label').textContent = `Card ${window.aetherCardIndex + 1} of ${cards.length}`;
    document.getElementById('card-front-text').textContent = card.term;
    document.getElementById('card-back-text').textContent = card.definition;
    document.getElementById('flashcard-interactive-el').classList.remove('flipped');
    document.getElementById('fcard-stat-easy').textContent = current.cardGrades.easy;
    document.getElementById('fcard-stat-again').textContent = current.cardGrades.hard;
}

async function handleFlashcardUpload(file, setBusy) {
    if (!file) return;
    const extension = file.name.split('.').pop().toLowerCase();
    if (!['pdf', 'txt', 'md', 'docx'].includes(extension)) {
        showToast('Choose a PDF, TXT, Markdown, or DOCX file.');
        return;
    }
    if (file.size > MAX_FILE_SIZE) {
        showToast('Files must be 25 MB or smaller.');
        return;
    }

    const targetSubject = subject();
    setBusy(true, 'Reading document…');
    try {
        const extracted = (await extractDocumentText(file)).trim();
        if (!extracted) throw new Error('No selectable text was found. Scanned PDFs need OCR before they can be used.');
        const sourceDocument = {
            id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
            name: file.name,
            size: file.size,
            text: extracted.slice(0, MAX_DOCUMENT_TEXT),
            truncated: extracted.length > MAX_DOCUMENT_TEXT
        };
        targetSubject.documents.unshift(sourceDocument);
        targetSubject.activeDocumentId = sourceDocument.id;
        saveState();
        if (subject() === targetSubject) renderDocuments();

        setBusy(true, 'Generating flashcards...');
        const answer = await requestAI([
            { role: 'system', content: 'Make concise, accurate active-recall flashcards grounded only in the supplied document. Return a JSON array of objects with term and definition string fields. Create 8 to 12 useful cards.' },
            { role: 'user', content: documentContext(sourceDocument) }
        ], 250, { expectJson: true, targetSubject });
        const cards = extractJsonArray(answer, 'cards');
        if (!cards.length || cards.some(item => !item.term || !item.definition)) {
            throw new Error('The AI returned invalid flashcards. Try generating the deck again.');
        }
        addFlashcardDeck(targetSubject, sourceDocument, cards);
        showToast(`${cards.length} flashcards created from ${file.name}.`);
    } catch (error) {
        console.error('Could not generate flashcards from the uploaded document:', error);
        showToast(error.message || 'Could not process this document.');
    } finally {
        setBusy(false);
    }
}

function initFlashcards() {
    const card = document.getElementById('flashcard-interactive-el');
    const uploadInput = document.getElementById('flashcard-upload-input');
    const uploadButton = document.getElementById('flashcard-upload-btn');
    const createButton = document.getElementById('create-deck-btn');
    const uploadStatus = document.getElementById('flashcard-upload-status');
    let isBusy = false;
    const setBusy = (busy, message = 'Generating flashcards...') => {
        isBusy = busy;
        uploadButton.disabled = busy;
        createButton.disabled = busy;
        uploadStatus.classList.toggle('hidden', !busy);
        uploadStatus.querySelector('span:last-child').textContent = message;
    };
    const startUpload = () => {
        if (!isBusy) uploadInput.click();
    };

    card.addEventListener('click', () => {
        if (isBusy) return;
        if (!activeFlashcardCards().length) startUpload();
        else card.classList.toggle('flipped');
    });
    card.addEventListener('keydown', event => {
        if ((event.key === 'Enter' || event.key === ' ') && !activeFlashcardCards().length) {
            event.preventDefault();
            startUpload();
        }
    });
    uploadButton.addEventListener('click', startUpload);
    uploadInput.addEventListener('change', () => {
        const file = uploadInput.files[0];
        uploadInput.value = '';
        if (file) void handleFlashcardUpload(file, setBusy);
    });
    document.getElementById('card-btn-next').addEventListener('click', () => renderCardAt((window.aetherCardIndex || 0) + 1));
    document.getElementById('card-btn-prev').addEventListener('click', () => renderCardAt((window.aetherCardIndex || 0) - 1));
    document.querySelectorAll('.btn-grade').forEach(button => button.addEventListener('click', () => {
        const grade = button.dataset.grade;
        if (grade === 'easy') subject().cardGrades.easy += 1;
        else subject().cardGrades.hard += 1;
        markStudyActivity();
        renderCardAt(window.aetherCardIndex || 0);
        if (grade === 'easy') renderCardAt((window.aetherCardIndex || 0) + 1);
    }));
    createButton.addEventListener('click', async () => {
        const targetSubject = subject();
        const sourceDocument = targetSubject.documents.find(doc => doc.id === targetSubject.activeDocumentId)
            || targetSubject.documents[0];
        if (!sourceDocument) return showToast('Upload a document before creating flashcards.');
        setBusy(true);
        try {
            const answer = await requestAI([
                { role: 'system', content: 'Make concise, accurate active-recall flashcards grounded only in the supplied document. Return a JSON array of objects with term and definition string fields. Create 8 to 12 useful cards.' },
                { role: 'user', content: documentContext(sourceDocument) }
            ], 250, { expectJson: true, targetSubject });
            const cards = extractJsonArray(answer, 'cards');
            if (!cards.length || cards.some(item => !item.term || !item.definition)) {
                throw new Error('The AI returned invalid flashcards. Try again.');
            }
            addFlashcardDeck(targetSubject, sourceDocument, cards);
            showToast(`${cards.length} flashcards created.`);
        } catch (error) {
            showToast(error.message);
        } finally {
            setBusy(false);
        }
    });
}

function refreshAnalytics() {
    const current = subject();
    const total = current.quizzes.reduce((sum, quiz) => sum + quiz.total, 0);
    const correct = current.quizzes.reduce((sum, quiz) => sum + quiz.score, 0);
    document.getElementById('stat-hours').textContent = `${(current.studySeconds / 3600).toFixed(1)} hrs`;
    document.getElementById('stat-quizzes').textContent = `${current.quizzes.length} Quizzes`;
    document.getElementById('stat-accuracy').textContent = `${total ? Math.round(correct / total * 100) : 0}%`;
    const dates = new Set(current.studyDates);
    let streak = 0;
    const cursor = new Date();
    while (dates.has(cursor.toISOString().slice(0, 10))) {
        streak += 1;
        cursor.setDate(cursor.getDate() - 1);
    }
    document.getElementById('stat-streak').textContent = `${streak} ${streak === 1 ? 'Day' : 'Days'}`;

    const barRects = Array.from(document.querySelectorAll('.svg-bar-chart rect.chart-bar'));
    const dayValues = [];
    for (let offset = 6; offset >= 0; offset -= 1) {
        const day = new Date();
        day.setDate(day.getDate() - offset);
        dayValues.push(current.dailyStudySeconds?.[day.toISOString().slice(0, 10)] || 0);
    }
    const maxSeconds = Math.max(3600, ...dayValues);
    barRects.forEach((rect, index) => {
        const height = Math.max(dayValues[index] ? 4 : 0, Math.round(dayValues[index] / maxSeconds * 150));
        rect.setAttribute('y', String(180 - height));
        rect.setAttribute('height', String(height));
        rect.setAttribute('aria-label', `${(dayValues[index] / 3600).toFixed(1)} study hours`);
    });

    const recent = current.quizzes.slice(-5);
    const points = recent.map((quiz, index) => {
        const x = 50 + index * 70;
        const y = 170 - (quiz.total ? quiz.score / quiz.total : 0) * 150;
        return { x, y };
    });
    const chart = document.querySelector('.svg-line-chart');
    const path = chart.querySelector('path');
    path.setAttribute('d', points.length > 1 ? points.map((point, index) => `${index ? 'L' : 'M'} ${point.x} ${point.y}`).join(' ') : '');
    chart.querySelectorAll('circle').forEach((circle, index) => {
        const point = points[index];
        circle.style.display = point ? '' : 'none';
        if (point) {
            circle.setAttribute('cx', String(point.x));
            circle.setAttribute('cy', String(point.y));
        }
    });
    chart.querySelectorAll('text').forEach((label, index) => {
        if (index < 5) label.textContent = recent[index] ? `Quiz ${current.quizzes.length - recent.length + index + 1}` : '';
    });
    const weekdayLabels = document.querySelectorAll('.svg-bar-chart text');
    const weekdays = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];
    weekdayLabels.forEach((label, index) => {
        if (index < 7) {
            const day = new Date();
            day.setDate(day.getDate() - (6 - index));
            label.textContent = weekdays[day.getDay()];
        }
    });
}

function renderSubjects() {
    const select = document.getElementById('subject-select');
    select.replaceChildren();
    appState.subjects.forEach(item => select.add(new Option(item.name, item.id)));
    select.value = appState.activeSubjectId;
}

function switchSubject(id) {
    appState.activeSubjectId = id;
    activeStudyStartedAt = Date.now();
    saveState();
    renderSubjects();
    renderDocuments();
    renderChat();
    renderSavedSummary();
    renderFlashcards();
    refreshCredits();
    refreshAnalytics();
}

function initSubjects() {
    document.getElementById('subject-select').addEventListener('change', event => switchSubject(event.target.value));
    document.getElementById('create-subject-btn').addEventListener('click', () => {
        const name = window.prompt('Name your subject:');
        if (!name || !name.trim()) return;
        const cleanName = name.trim().slice(0, 50);
        if (appState.subjects.some(item => item.name.toLowerCase() === cleanName.toLowerCase())) return showToast('A subject with that name already exists.');
        const created = createSubject(cleanName);
        appState.subjects.push(created);
        appState.activeSubjectId = created.id;
        switchSubject(created.id);
    });
}

function initAccount() {
    const apiModal = document.getElementById('api-key-modal');
    document.getElementById('api-key-btn').addEventListener('click', () => {
        const storageKey = userStorageKey(API_KEY_STORAGE);
        document.getElementById('api-key-input').value = storageKey ? localStorage.getItem(storageKey) || '' : '';
        openDialog('api-key-modal');
    });
    document.getElementById('save-api-key-btn').addEventListener('click', async event => {
        const key = document.getElementById('api-key-input').value.trim();
        if (!key) return showToast('Enter a Gemini API key, or use “Remove key” to clear it.');
        const storageKey = userStorageKey(API_KEY_STORAGE);
        if (!storageKey) return showToast('Sign in before saving an API key.');
        const button = event.currentTarget;
        button.disabled = true;
        button.textContent = 'Checking key…';
        try {
            let availableModel = false;
            let lastModelError = '';
            for (const model of GEMINI_MODELS) {
                const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}?key=${encodeURIComponent(key)}`);
                const models = await response.json().catch(() => ({}));
                if (response.status === 429 || response.status === 503 || response.status === 404) {
                    lastModelError = models.error?.message || `${model} is unavailable (${response.status}).`;
                    continue;
                }
                if (!response.ok) {
                    throw new Error(models.error?.message || `Gemini key check failed (${response.status}). Verify the key and API access.`);
                }
                if (models.supportedGenerationMethods?.includes('generateContent')) {
                    availableModel = true;
                    break;
                }
                lastModelError = `This key cannot use ${model} generateContent.`;
            }
            if (!availableModel) throw new Error(lastModelError || 'This key cannot access any configured Gemini model.');
            localStorage.setItem(storageKey, key);
            apiModal.close();
            showToast('Gemini API key verified and saved for this account on this browser.');
        } catch (error) {
            showToast(error.message || 'Could not verify the key. Check your internet connection.');
        } finally {
            button.disabled = false;
            button.textContent = 'Test key & Save';
        }
    });
    document.getElementById('remove-api-key-btn').addEventListener('click', () => {
        const storageKey = userStorageKey(API_KEY_STORAGE);
        if (storageKey) localStorage.removeItem(storageKey);
        document.getElementById('api-key-input').value = '';
        apiModal.close();
        showToast('Gemini API key removed. Local study mode is ready to use.');
    });
    document.querySelector('.topbar-icon-btn[aria-label="Notifications"]').addEventListener('click', () => {
        const count = subject().documents.length;
        document.getElementById('notifications-content').textContent = count
            ? `You have ${count} document${count === 1 ? '' : 's'} in ${subject().name}. Your study data syncs with your account.`
            : 'No documents yet. Upload a PDF, DOCX, or TXT file in the Study Library to get started.';
        openDialog('notifications-modal');
    });
    document.getElementById('close-notifications-btn').addEventListener('click', () => document.getElementById('notifications-modal').close());
    document.getElementById('dashboard-upgrade-btn').addEventListener('click', () => openDialog('upgrade-modal'));
    document.getElementById('upgrade-add-key-btn').addEventListener('click', () => {
        document.getElementById('upgrade-modal').close();
        document.getElementById('api-key-btn').click();
    });
    document.getElementById('dashboard-signout-btn').addEventListener('click', () => openDialog('signout-modal'));
    document.getElementById('cancel-signout-btn').addEventListener('click', () => document.getElementById('signout-modal').close());
    document.getElementById('confirm-signout-btn').addEventListener('click', async event => {
        const button = event.currentTarget;
        button.disabled = true;
        document.getElementById('signout-modal').close();
        try {
            requireFirebase();
            await flushCloudSave();
        } catch (error) {
            console.error('Could not sync before sign out:', error);
            showToast(`Cloud sync failed before sign out: ${error.message}`);
        }
        try {
            await auth.signOut();
        } catch (error) {
            console.error('Could not sign out:', error);
            showToast(`Sign out failed: ${error.message}`);
        } finally {
            button.disabled = false;
        }
    });
}

function switchView(viewId) {
    document.querySelectorAll('.app-view').forEach(view => {
        view.classList.add('hidden');
        view.classList.remove('active');
    });
    const view = document.getElementById(viewId);
    if (view) {
        view.classList.remove('hidden');
        view.classList.add('active');
    }
    if (viewId === 'dashboard-view') {
        activeStudyStartedAt = Date.now();
        renderSubjects();
        renderDocuments();
        renderChat();
        renderSavedSummary();
        renderFlashcards();
        refreshCredits();
        refreshAnalytics();
    }
    window.scrollTo(0, 0);
}

function initAuthAndNavigation() {
    const signupOnly = document.querySelectorAll('.signup-only');
    const signinOnly = document.querySelectorAll('.signin-only');
    const toggle = document.getElementById('auth-toggle-link');
    const form = document.getElementById('auth-form-el');
    let signup = false;
    function setSignup(value) {
        signup = value;
        document.getElementById('auth-title-text').textContent = signup ? 'Create Account' : 'Welcome Back';
        document.getElementById('auth-subtitle-text').textContent = signup ? 'Start your study workspace' : 'Log in to enter your cognitive study workspace';
        document.getElementById('auth-submit-btn').textContent = signup ? 'Create Account' : 'Sign In';
        document.getElementById('auth-toggle-desc').textContent = signup ? 'Already have an account?' : "Don't have an account?";
        toggle.textContent = signup ? 'Sign In' : 'Sign Up';
        signupOnly.forEach(node => node.classList.toggle('hidden', !signup));
        signinOnly.forEach(node => node.classList.toggle('hidden', signup));
        document.getElementById('signup-name').required = signup;
        document.getElementById('signup-agree').required = signup;
    }
    toggle.addEventListener('click', event => {
        event.preventDefault();
        setSignup(!signup);
    });
    form.addEventListener('submit', async event => {
        event.preventDefault();
        const email = document.getElementById('auth-email').value.trim();
        const password = document.getElementById('auth-password').value;
        const button = document.getElementById('auth-submit-btn');
        button.disabled = true;
        button.textContent = signup ? 'Creating account…' : 'Signing in…';
        try {
            requireFirebase();
            if (signup) {
                const name = document.getElementById('signup-name').value.trim();
                const credential = await auth.createUserWithEmailAndPassword(email, password);
                await credential.user.updateProfile({ displayName: name });
                if (firebaseUser?.uid === credential.user.uid) {
                    appState.profile = profileForUser(credential.user);
                    refreshProfile(credential.user);
                    saveState();
                }
            } else {
                await auth.signInWithEmailAndPassword(email, password);
            }
        } catch (error) {
            console.error('Email authentication failed:', error);
            showToast(error.message || 'Could not authenticate. Please try again.');
        } finally {
            button.disabled = false;
            button.textContent = signup ? 'Create Account' : 'Sign In';
        }
    });
    document.getElementById('btn-google-auth').addEventListener('click', async event => {
        const button = event.currentTarget;
        button.disabled = true;
        try {
            requireFirebase();
            await auth.signInWithPopup(new firebase.auth.GoogleAuthProvider());
        } catch (error) {
            console.error('Google authentication failed:', error);
            showToast(error.message || 'Google sign-in failed. Please try again.');
        } finally {
            button.disabled = false;
        }
    });
    document.getElementById('nav-signin-btn').addEventListener('click', () => {
        setSignup(false);
        switchView('auth-view');
    });
    ['nav-getstarted-btn', 'hero-get-started', 'pricing-pro-cta'].forEach(id => document.getElementById(id).addEventListener('click', () => {
        setSignup(true);
        switchView('auth-view');
    }));
    ['hl-card-cta', 'pricing-free-cta'].forEach(id => document.getElementById(id).addEventListener('click', () => {
        setSignup(true);
        switchView('auth-view');
    }));
    document.getElementById('auth-back-btn').addEventListener('click', () => switchView('landing-view'));
    document.getElementById('hero-watch-demo').addEventListener('click', () => document.getElementById('preview-section').scrollIntoView({ behavior: 'smooth' }));
    document.querySelectorAll('.feature-link[data-target]').forEach(link => link.addEventListener('click', () => {
        setSignup(false);
        switchView('auth-view');
    }));
    document.querySelectorAll('.faq-question').forEach(question => question.addEventListener('click', () => {
        const item = question.closest('.faq-item');
        const wasActive = item.classList.contains('active');
        document.querySelectorAll('.faq-item').forEach(other => other.classList.remove('active'));
        if (!wasActive) item.classList.add('active');
    }));
    document.getElementById('pricing-toggle').addEventListener('change', event => {
        document.getElementById('price-pro').textContent = event.target.checked ? '7' : '9';
        document.getElementById('period-pro').textContent = event.target.checked ? '/month, billed yearly' : '/month';
    });
    document.querySelectorAll('.sidebar-link').forEach(link => link.addEventListener('click', event => {
        event.preventDefault();
        document.querySelectorAll('.sidebar-link').forEach(item => item.classList.remove('active'));
        link.classList.add('active');
        document.querySelectorAll('.dash-view-content').forEach(view => view.classList.remove('active'));
        document.getElementById(`dash-${link.dataset.view}-view`).classList.add('active');
        document.querySelector('.dashboard-sidebar').classList.remove('mobile-open');
        renderIcons();
    }));
    document.getElementById('dashboard-menu-btn').addEventListener('click', () => {
        document.querySelector('.dashboard-sidebar').classList.toggle('mobile-open');
    });
    window.addEventListener('scroll', () => document.querySelector('.navbar')?.classList.toggle('scrolled', window.scrollY > 20));
    document.getElementById('mobile-toggle').addEventListener('click', () => {
        const links = document.querySelector('.nav-links');
        links.style.display = links.style.display === 'flex' ? '' : 'flex';
        links.style.flexDirection = 'column';
    });
}

document.addEventListener('DOMContentLoaded', () => {
    initAuthAndNavigation();
    initSubjects();
    initAccount();
    initUpload();
    initChat();
    initSummarizer();
    initQuiz();
    initFlashcards();
    auth.onAuthStateChanged(user => {
        if (user) void activateUser(user);
        else clearAuthenticatedState();
    }, error => {
        console.error('Firebase authentication state failed:', error);
        showToast(`Authentication state error: ${error.message}`);
    });
    renderSubjects();
    renderDocuments();
    renderChat();
    renderFlashcards();
    refreshCredits();
    refreshAnalytics();
    renderIcons();
    setInterval(() => {
        const dashboardVisible = document.getElementById('dashboard-view').classList.contains('active') && document.visibilityState === 'visible';
        if (dashboardVisible) {
            const elapsed = Math.floor((Date.now() - activeStudyStartedAt) / 1000);
            if (elapsed >= 60) {
                const current = subject();
                current.studySeconds += elapsed;
                const today = new Date().toISOString().slice(0, 10);
                current.dailyStudySeconds = current.dailyStudySeconds || {};
                current.dailyStudySeconds[today] = (current.dailyStudySeconds[today] || 0) + elapsed;
                activeStudyStartedAt = Date.now();
                markStudyActivity();
                refreshAnalytics();
            }
        } else {
            activeStudyStartedAt = Date.now();
        }
    }, 60000);
});
