// Import the functions you need from the SDKs you need
import { initializeApp } from "https://www.gstatic.com/firebasejs/10.8.0/firebase-app.js";
import { getAnalytics, logEvent } from "https://www.gstatic.com/firebasejs/10.8.0/firebase-analytics.js";

// Your web app's Firebase configuration
const firebaseConfig = {
  apiKey: "AIzaSyB2fEUSVtI2rddUj9h4yaj7Mt0jKFF3Fcc",
  authDomain: "aether-ai-67eb0.firebaseapp.com",
  projectId: "aether-ai-67eb0",
  storageBucket: "aether-ai-67eb0.firebasestorage.app",
  messagingSenderId: "9913622233",
  appId: "1:9913622233:web:63b45352f0f023ebbd68c8",
  measurementId: "G-PH85SX1Z8H"
};

// Initialize Firebase
const app = initializeApp(firebaseConfig);
const analytics = getAnalytics(app);

// Initialize Lucide Icons and elements on load
document.addEventListener('DOMContentLoaded', () => {
    lucide.createIcons();
    initNavbarScroll();
    initFAQAccordion();
    initAuthFlow();
    initNavigation();
    initDashboard();

    // Log initial home screen load
    logEvent(analytics, 'screen_view', {
        screen_name: 'landing-view',
        app_name: 'Aether AI'
    });
});


/* ==========================================================================
   NAVBAR & SCROLL EFFECTS
   ========================================================================== */
function initNavbarScroll() {
    const navbar = document.querySelector('.navbar');
    window.addEventListener('scroll', () => {
        if (window.scrollY > 20) {
            navbar.classList.add('scrolled');
        } else {
            navbar.classList.remove('scrolled');
        }
    });
}

/* ==========================================================================
   FAQ ACCORDION
   ========================================================================== */
function initFAQAccordion() {
    const faqItems = document.querySelectorAll('.faq-item');
    
    faqItems.forEach(item => {
        const questionBtn = item.querySelector('.faq-question');
        
        questionBtn.addEventListener('click', () => {
            const isActive = item.classList.contains('active');
            
            // Close all items
            faqItems.forEach(i => i.classList.remove('active'));
            
            // Toggle current item
            if (!isActive) {
                item.classList.add('active');
            }
        });
    });
}

/* ==========================================================================
   AUTHENTICATION LOGIC (SIGN IN / SIGN UP SWITCHER)
   ========================================================================== */
let isSignUpMode = false;

function initAuthFlow() {
    const authForm = document.getElementById('auth-form-el');
    const authTitle = document.getElementById('auth-title-text');
    const authSubtitle = document.getElementById('auth-subtitle-text');
    const authSubmitBtn = document.getElementById('auth-submit-btn');
    const authToggleLink = document.getElementById('auth-toggle-link');
    const authToggleDesc = document.getElementById('auth-toggle-desc');
    const signupOnlyFields = document.querySelectorAll('.signup-only');
    const signinOnlyFields = document.querySelectorAll('.signin-only');

    if (!authToggleLink) return;

    authToggleLink.addEventListener('click', (e) => {
        e.preventDefault();
        isSignUpMode = !isSignUpMode;
        
        if (isSignUpMode) {
            authTitle.textContent = "Create Account";
            authSubtitle.textContent = "Start your 14-day free trial of Aether Pro";
            authSubmitBtn.textContent = "Create Account";
            authToggleDesc.textContent = "Already have an account?";
            authToggleLink.textContent = "Sign In";
            
            signupOnlyFields.forEach(el => el.classList.remove('hidden'));
            signinOnlyFields.forEach(el => el.classList.add('hidden'));
            
            // Require name and terms
            document.getElementById('signup-name').required = true;
            document.getElementById('signup-agree').required = true;
        } else {
            authTitle.textContent = "Welcome Back";
            authSubtitle.textContent = "Log in to enter your cognitive study workspace";
            authSubmitBtn.textContent = "Sign In";
            authToggleDesc.textContent = "Don't have an account?";
            authToggleLink.textContent = "Sign Up";
            
            signupOnlyFields.forEach(el => el.classList.add('hidden'));
            signinOnlyFields.forEach(el => el.classList.remove('hidden'));
            
            // Do not require name and terms
            document.getElementById('signup-name').required = false;
            document.getElementById('signup-agree').required = false;
        }
        lucide.createIcons();
    });

    // Handle Auth Submission Form
    authForm.addEventListener('submit', (e) => {
        e.preventDefault();
        
        const email = document.getElementById('auth-email').value;
        let displayName = "Alex Mercer";
        
        if (isSignUpMode) {
            displayName = document.getElementById('signup-name').value || "New Learner";
        } else {
            // Pick name from email prefix as fallback mockup
            displayName = email.split('@')[0];
            displayName = displayName.charAt(0).toUpperCase() + displayName.slice(1);
        }

        // Update profile widgets globally
        document.getElementById('user-display-name').textContent = displayName;
        document.getElementById('user-display-email').textContent = email;
        document.getElementById('user-display-avatar').textContent = displayName.substring(0, 2).toUpperCase();

        // Simulate short loading state
        authSubmitBtn.disabled = true;
        authSubmitBtn.innerHTML = '<div class="spinner" style="width: 18px; height: 18px; border-width: 2px; margin: 0 auto;"></div>';
        
        setTimeout(() => {
            authSubmitBtn.disabled = false;
            authSubmitBtn.textContent = isSignUpMode ? "Create Account" : "Sign In";
            
            // Navigate to Dashboard
            switchView('dashboard-view');
        }, 1200);
    });

    // Google Auth Button Simulation
    document.getElementById('btn-google-auth').addEventListener('click', () => {
        const btn = document.getElementById('btn-google-auth');
        const originalText = btn.innerHTML;
        btn.disabled = true;
        btn.innerHTML = '<div class="spinner" style="width: 18px; height: 18px; border-width: 2px; margin: 0 auto;"></div>';
        
        setTimeout(() => {
            btn.disabled = false;
            btn.innerHTML = originalText;
            
            // Navigate to Dashboard
            document.getElementById('user-display-name').textContent = "Alex Mercer";
            document.getElementById('user-display-email').textContent = "alex.mercer@gmail.com";
            document.getElementById('user-display-avatar').textContent = "AM";
            switchView('dashboard-view');
        }, 800);
    });
}

/* ==========================================================================
   SPA ROUTING & VIEW CONTROLS
   ========================================================================== */
function switchView(viewId) {
    const views = document.querySelectorAll('.app-view');
    views.forEach(view => {
        view.classList.remove('active');
        view.classList.add('hidden');
    });

    const activeView = document.getElementById(viewId);
    if (activeView) {
        activeView.classList.remove('hidden');
        activeView.classList.add('active');
        
        // Log view transition to Firebase Analytics
        logEvent(analytics, 'screen_view', {
            screen_name: viewId,
            app_name: 'Aether AI'
        });
        
        // Custom transitions or side effect
        if (viewId === 'dashboard-view') {
            // Trigger animation or recalculate layout if needed
            window.dispatchEvent(new Event('resize'));
            // Refresh icons in dashboard
            lucide.createIcons();
        } else {
            // Reset forms and options
            isSignUpMode = false;
        }
    }
    
    // Scroll window back to top
    window.scrollTo(0, 0);
}

function initNavigation() {
    // Navigation events to login
    document.getElementById('nav-signin-btn').addEventListener('click', () => {
        isSignUpMode = false;
        switchView('auth-view');
        // Ensure sign-in mode shows up
        document.getElementById('auth-toggle-link').click();
        document.getElementById('auth-toggle-link').click(); // toggle twice to force correct state
    });

    document.getElementById('nav-getstarted-btn').addEventListener('click', () => {
        switchView('auth-view');
        // Ensure sign-up mode shows up
        if (!isSignUpMode) {
            document.getElementById('auth-toggle-link').click();
        }
    });

    document.getElementById('hero-get-started').addEventListener('click', () => {
        switchView('auth-view');
        if (!isSignUpMode) {
            document.getElementById('auth-toggle-link').click();
        }
    });

    document.getElementById('hl-card-cta').addEventListener('click', () => {
        switchView('auth-view');
    });

    document.getElementById('pricing-free-cta').addEventListener('click', () => {
        switchView('auth-view');
    });

    document.getElementById('pricing-pro-cta').addEventListener('click', () => {
        switchView('auth-view');
        if (!isSignUpMode) {
            document.getElementById('auth-toggle-link').click();
        }
    });

    document.getElementById('auth-back-btn').addEventListener('click', () => {
        switchView('landing-view');
    });

    document.getElementById('dashboard-signout-btn').addEventListener('click', () => {
        switchView('landing-view');
    });

    // Mobile Navbar Menu Toggle
    const mobileToggle = document.getElementById('mobile-toggle');
    const navLinks = document.querySelector('.nav-links');
    if (mobileToggle) {
        mobileToggle.addEventListener('click', () => {
            const isVisible = navLinks.style.display === 'flex';
            if (isVisible) {
                navLinks.style.display = 'none';
            } else {
                navLinks.style.display = 'flex';
                navLinks.style.flexDirection = 'column';
                navLinks.style.position = 'absolute';
                navLinks.style.top = '70px';
                navLinks.style.left = '0';
                navLinks.style.width = '100%';
                navLinks.style.backgroundColor = 'var(--bg-white)';
                navLinks.style.padding = '20px';
                navLinks.style.borderBottom = '1px solid var(--border-light)';
                navLinks.style.boxShadow = 'var(--shadow-md)';
                navLinks.style.gap = '16px';
            }
        });
    }

    // Handle Landing page feature-link redirection (auto redirects to sign up)
    const featureLinks = document.querySelectorAll('.feature-link');
    featureLinks.forEach(link => {
        link.addEventListener('click', () => {
            switchView('auth-view');
        });
    });

    // Handle Watch Demo CTA
    document.getElementById('hero-watch-demo').addEventListener('click', () => {
        // Smooth scroll to Interactive Preview section
        document.getElementById('preview-section').scrollIntoView({ behavior: 'smooth' });
    });
}

/* ==========================================================================
   AI DASHBOARD CONTROLLERS
   ========================================================================== */
function initDashboard() {
    // 1. Sidebar views manager
    const sidebarLinks = document.querySelectorAll('.sidebar-link');
    const dashViews = document.querySelectorAll('.dash-view-content');

    sidebarLinks.forEach(link => {
        link.addEventListener('click', (e) => {
            e.preventDefault();
            const viewTarget = link.getAttribute('data-view');
            
            // Switch active link
            sidebarLinks.forEach(l => l.classList.remove('active'));
            link.classList.add('active');

            // Switch sub-view visible container
            dashViews.forEach(v => v.classList.remove('active'));
            
            let targetElId = 'dash-chat-view';
            if (viewTarget === 'summarizer') targetElId = 'dash-summarizer-view';
            else if (viewTarget === 'quiz') targetElId = 'dash-quiz-view';
            else if (viewTarget === 'flashcards') targetElId = 'dash-flashcards-view';
            else if (viewTarget === 'analytics') targetElId = 'dash-analytics-view';

            const activeViewEl = document.getElementById(targetElId);
            if (activeViewEl) {
                activeViewEl.classList.add('active');
            }
            lucide.createIcons();
        });
    });

    // 2. Chat Module
    initChatModule();

    // 3. Upload File / Dropzone Module
    initUploadModule();

    // 4. Notes Summarizer Module
    initSummarizerModule();

    // 5. Quiz Generator Module
    initQuizModule();

    // 6. Flashcard Player Module
    initFlashcardsModule();
}

/* --------------------------------------------------------------------------
   DASHBOARD CHAT MODULE
   -------------------------------------------------------------------------- */
const chatbotDatabase = {
    cellDivision: "I have successfully processed your cell division file. Mitosis divides somatic cells into 2 identical diploid cells, whereas Meiosis splits germ cells into 4 unique haploid gametes. Ask me details on stages (Prophase, Metaphase, Anaphase, Telophase).",
    mitosisPhases: "Mitosis has four main stages:\n1. **Prophase**: Chromosomes condense, spindle forms.\n2. **Metaphase**: Chromosomes line up along the equator (Metaphase plate).\n3. **Anaphase**: Sister chromatids are pulled apart to opposite poles.\n4. **Telophase**: Nuclear envelopes reform around chromosomes.",
    sortingAlgo: "Sorting algorithms arrange items in an order. Standard methods include:\n- **Bubble Sort**: Simple, O(n^2), swaps adjacent elements.\n- **Quick Sort**: Divide-and-conquer, average O(n log n), worst-case O(n^2).\n- **Merge Sort**: Stable, guaranteed O(n log n), splits lists in halves.",
    genericStudy: "That's an excellent studying question! The best way to lock this information in is to generate a custom quiz or active recall flashcards using the side menus. Would you like to review notes on cell structures or coding logic?",
    defaultReply: "Interesting question! Based on active syllabus objectives, I suggest summarizing this concept or reviewing active cards. What specific topic should we focus on next?"
};

function initChatModule() {
    const chatForm = document.getElementById('chat-input-form');
    const chatTextbox = document.getElementById('chat-textbox');
    const chatStream = document.getElementById('chat-messages-stream');
    const clearChatBtn = document.getElementById('clear-chat-btn');
    const quickPrompts = document.querySelectorAll('.q-prompt-btn');

    // Send Message Trigger
    chatForm.addEventListener('submit', (e) => {
        e.preventDefault();
        const rawText = chatTextbox.value.trim();
        if (!rawText) return;

        sendMessageUser(rawText);
        chatTextbox.value = '';
        
        // Trigger AI reply
        triggerChatbotReply(rawText);
    });

    // Handle textbox resizing
    chatTextbox.addEventListener('input', () => {
        chatTextbox.style.height = 'auto';
        chatTextbox.style.height = (chatTextbox.scrollHeight) + 'px';
    });

    // Handle Quick Prompt Buttons
    quickPrompts.forEach(btn => {
        btn.addEventListener('click', () => {
            const promptText = btn.textContent;
            sendMessageUser(promptText);
            triggerChatbotReply(promptText);
        });
    });

    // Clear Chat Handler
    clearChatBtn.addEventListener('click', () => {
        chatStream.innerHTML = `
            <div class="message system-msg">
                <div class="msg-avatar"><i data-lucide="sparkles"></i></div>
                <div class="msg-content">
                    <p><strong>Chat Cleared.</strong> Ask me anything or select a prompt below to restart the tutoring session.</p>
                    <div class="quick-prompts">
                        <button class="q-prompt-btn">Explain photosynthesis simply</button>
                        <button class="q-prompt-btn">Create a 5-step CS study plan</button>
                        <button class="q-prompt-btn">What is a quadratic residue?</button>
                    </div>
                </div>
            </div>
        `;
        // Refresh prompt event listeners for newly injected buttons
        const newPrompts = chatStream.querySelectorAll('.q-prompt-btn');
        newPrompts.forEach(p => {
            p.addEventListener('click', () => {
                const promptText = p.textContent;
                sendMessageUser(promptText);
                triggerChatbotReply(promptText);
            });
        });
        lucide.createIcons();
    });

    function sendMessageUser(text) {
        const msgNode = document.createElement('div');
        msgNode.className = 'message user-msg';
        msgNode.innerHTML = `
            <div class="msg-avatar"><i data-lucide="user"></i></div>
            <div class="msg-content">
                <p>${escapeHTML(text)}</p>
            </div>
        `;
        chatStream.appendChild(msgNode);
        scrollToBottom();
        lucide.createIcons();
    }

    function scrollToBottom() {
        chatStream.scrollTop = chatStream.scrollHeight;
    }
}

function escapeHTML(str) {
    return str.replace(/[&<>'"]/g, 
        tag => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;', '"': '&quot;' }[tag] || tag)
    );
}

// Global active file indicator
let activeParsedFile = "Biology Unit 2 - Mitosis.pdf";

function triggerChatbotReply(userQuery) {
    const chatStream = document.getElementById('chat-messages-stream');
    
    // Create typing bubble
    const typingNode = document.createElement('div');
    typingNode.className = 'message system-msg temp-typing';
    typingNode.innerHTML = `
        <div class="msg-avatar"><i data-lucide="sparkles"></i></div>
        <div class="msg-content">
            <div class="spinner" style="width: 14px; height: 14px; border-width: 2px;"></div>
        </div>
    `;
    chatStream.appendChild(typingNode);
    chatStream.scrollTop = chatStream.scrollHeight;
    lucide.createIcons();

    // Formulate answer based on text matching
    let replyText = chatbotDatabase.defaultReply;
    const queryLower = userQuery.toLowerCase();

    if (queryLower.includes('mitosis') || queryLower.includes('cell') || queryLower.includes('division')) {
        if (queryLower.includes('stage') || queryLower.includes('phase') || queryLower.includes('difference') || queryLower.includes('explain')) {
            replyText = chatbotDatabase.mitosisPhases;
        } else {
            replyText = chatbotDatabase.cellDivision;
        }
    } else if (queryLower.includes('sort') || queryLower.includes('algorithm') || queryLower.includes('quick') || queryLower.includes('merge')) {
        replyText = chatbotDatabase.sortingAlgo;
    } else if (queryLower.includes('study') || queryLower.includes('plan') || queryLower.includes('how to')) {
        replyText = chatbotDatabase.genericStudy;
    }

    // Delay writing reply
    setTimeout(() => {
        // Remove typing bubble
        const tempBubble = chatStream.querySelector('.temp-typing');
        if (tempBubble) chatStream.removeChild(tempBubble);

        const msgNode = document.createElement('div');
        msgNode.className = 'message system-msg';
        
        // Convert double stars to bold tags
        let formattedText = escapeHTML(replyText).replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>');
        // Convert lines to breaks
        formattedText = formattedText.replace(/\n/g, '<br>');

        msgNode.innerHTML = `
            <div class="msg-avatar"><i data-lucide="bot"></i></div>
            <div class="msg-content">
                <p>${formattedText}</p>
            </div>
        `;
        chatStream.appendChild(msgNode);
        chatStream.scrollTop = chatStream.scrollHeight;
        lucide.createIcons();

        // Increment token count simulator
        incrementTokenCredits(150);
    }, 1500);
}

function incrementTokenCredits(amount) {
    const tokenCountEl = document.getElementById('token-count');
    const progressFill = document.querySelector('.token-progress-fill');
    
    let currentTokens = parseInt(tokenCountEl.textContent.replace(/,/g, ''));
    let newTokens = currentTokens + amount;
    
    if (newTokens > 10000) newTokens = 10000;
    
    tokenCountEl.textContent = newTokens.toLocaleString();
    const percent = Math.round((newTokens / 10000) * 100);
    document.querySelector('.token-limit-widget .percent').textContent = percent + '%';
    progressFill.style.width = percent + '%';
}

/* --------------------------------------------------------------------------
   UPLOAD PDF / DROPAREA MODULE
   -------------------------------------------------------------------------- */
function initUploadModule() {
    const dropzone = document.getElementById('upload-dropzone');
    const fileInput = document.getElementById('dropzone-file-input');
    const chatAttachBtn = document.getElementById('chat-attach-btn');
    const chatFileAttach = document.getElementById('chat-file-attach');
    const progressCard = document.getElementById('upload-progress-card');
    const progressFill = document.getElementById('upload-progress-fill');
    const progressPercent = document.getElementById('upload-percent');
    const fileNameEl = document.getElementById('uploading-file-name');
    const statusTextEl = document.getElementById('upload-status-text');
    const libraryList = document.getElementById('library-list-el');
    const libraryCount = document.getElementById('library-count');

    // Trigger select dialog
    dropzone.addEventListener('click', () => {
        fileInput.click();
    });

    fileInput.addEventListener('change', (e) => {
        if (e.target.files.length > 0) {
            handleUploadedFile(e.target.files[0]);
        }
    });

    // Chat paperclip trigger
    chatAttachBtn.addEventListener('click', () => {
        chatFileAttach.click();
    });

    chatFileAttach.addEventListener('change', (e) => {
        if (e.target.files.length > 0) {
            handleUploadedFile(e.target.files[0]);
        }
    });

    // Drag-and-drop actions
    ['dragenter', 'dragover'].forEach(eventName => {
        dropzone.addEventListener(eventName, (e) => {
            e.preventDefault();
            dropzone.style.borderColor = 'var(--accent-hover)';
            dropzone.style.backgroundColor = 'var(--bg-secondary)';
        }, false);
    });

    ['dragleave', 'drop'].forEach(eventName => {
        dropzone.addEventListener(eventName, (e) => {
            e.preventDefault();
            dropzone.style.borderColor = 'rgba(96, 165, 250, 0.4)';
            dropzone.style.backgroundColor = '#FAFCFF';
        }, false);
    });

    dropzone.addEventListener('drop', (e) => {
        const dt = e.dataTransfer;
        const files = dt.files;
        if (files.length > 0) {
            handleUploadedFile(files[0]);
        }
    });

    function handleUploadedFile(file) {
        // Toggle dropzone view and load view
        dropzone.classList.add('hidden');
        progressCard.classList.remove('hidden');
        
        fileNameEl.textContent = file.name;
        progressFill.style.width = '0%';
        progressPercent.textContent = '0%';
        statusTextEl.textContent = "Uploading file contents...";

        let percent = 0;
        const uploadInterval = setInterval(() => {
            percent += 10;
            progressFill.style.width = percent + '%';
            progressPercent.textContent = percent + '%';

            if (percent === 50) {
                statusTextEl.textContent = "OCR scanning and text parsing...";
            }
            if (percent === 80) {
                statusTextEl.textContent = "Formulating flashcards and index maps...";
            }

            if (percent >= 100) {
                clearInterval(uploadInterval);
                setTimeout(() => {
                    progressCard.classList.add('hidden');
                    dropzone.classList.remove('hidden');
                    
                    // Add file to library DOM
                    addNewFileToLibrary(file);
                }, 500);
            }
        }, 150);
    }

    function addNewFileToLibrary(file) {
        activeParsedFile = file.name;
        const fileSizeMB = (file.size / (1024 * 1024)).toFixed(1);
        
        // Remove default-doc if exists
        const defaultDoc = document.getElementById('default-doc-item');
        if (defaultDoc) {
            defaultDoc.classList.remove('default-doc');
        }

        const newDocNode = document.createElement('div');
        newDocNode.className = 'document-item';
        newDocNode.innerHTML = `
            <div class="doc-icon"><i data-lucide="file-text"></i></div>
            <div class="doc-details">
                <h5 class="doc-name" title="${escapeHTML(file.name)}">${escapeHTML(file.name)}</h5>
                <span class="doc-meta">${fileSizeMB} MB • Active recall generated</span>
            </div>
            <button class="doc-action-btn delete-doc" title="Remove Document">
                <i data-lucide="x"></i>
            </button>
        `;
        libraryList.appendChild(newDocNode);
        
        const count = libraryList.querySelectorAll('.document-item').length;
        libraryCount.textContent = `${count} file${count > 1 ? 's' : ''} loaded`;
        
        // Register delete handler
        newDocNode.querySelector('.delete-doc').addEventListener('click', (e) => {
            e.stopPropagation();
            libraryList.removeChild(newDocNode);
            const updateCount = libraryList.querySelectorAll('.document-item').length;
            libraryCount.textContent = `${updateCount} file${updateCount > 1 ? 's' : ''} loaded`;
            
            if (updateCount === 0) {
                activeParsedFile = null;
            }
        });

        // Trigger bot alert message in chat
        const chatStream = document.getElementById('chat-messages-stream');
        const alertNode = document.createElement('div');
        alertNode.className = 'message system-msg';
        alertNode.innerHTML = `
            <div class="msg-avatar"><i data-lucide="bot"></i></div>
            <div class="msg-content">
                <p>I have processed **${escapeHTML(file.name)}** successfully! I've loaded the study model. You can now request summaries, study guides, or custom quizzes based on this file.</p>
            </div>
        `;
        chatStream.appendChild(alertNode);
        chatStream.scrollTop = chatStream.scrollHeight;

        // Populate Summarizer select menu
        const sumSelect = document.getElementById('summarizer-doc-select');
        const option = document.createElement('option');
        option.value = file.name;
        option.textContent = `${file.name} (${fileSizeMB} MB)`;
        sumSelect.appendChild(option);

        // Populate Quiz select menu
        const quizSelect = document.getElementById('quiz-doc-select');
        const qOption = document.createElement('option');
        qOption.value = file.name;
        qOption.textContent = `Active PDF: ${file.name}`;
        quizSelect.insertBefore(qOption, quizSelect.firstChild);
        quizSelect.value = file.name;

        lucide.createIcons();
    }
}

/* --------------------------------------------------------------------------
   SUMMARIZER MODULE
   -------------------------------------------------------------------------- */
const summaryTextDatabase = {
    mitosis: `
        <h4>Summary: Biology Unit 2 - Mitosis</h4>
        <blockquote>Mitosis is cell division in which the nucleus divides into nuclei containing the same number of chromosomes. It facilitates growth, healing, and tissue maintenance.</blockquote>
        
        <h4>Key Takeaways</h4>
        <ul>
            <li><strong>Diploid State:</strong> Creates 2 identical somatic daughter cells, preserving genetic codes.</li>
            <li><strong>Mitotic Phase:</strong> Divided into 4 distinct phases: Prophase, Metaphase, Anaphase, and Telophase (PMAT).</li>
            <li><strong>Cytokinesis:</strong> The physical division of cytoplasm that occurs immediately after telophase. Forms a cell plate in plants and cleavage furrow in animal cells.</li>
            <li><strong>Regulatory Checkpoints:</strong> Controlled by cyclin-dependent kinases (CDKs) to prevent uninhibited cancer division.</li>
        </ul>

        <h4>Important Vocabulary</h4>
        <ul>
            <li><strong>Centromere:</strong> Part of a chromosome that links sister chromatids.</li>
            <li><strong>Spindle Fibers:</strong> Microtubules that guide sister chromatids to poles.</li>
            <li><strong>Chromatin:</strong> Uncoiled DNA structures present during Interphase.</li>
        </ul>
    `,
    customText: `
        <h4>Custom Note Summary</h4>
        <blockquote>The provided notes describe fundamental conceptual outlines. Here is the structured AI breakdown of your text.</blockquote>
        
        <h4>Key Takeaways</h4>
        <ul>
            <li><strong>Primary Focus:</strong> Highlights the core theme of your pasted paragraphs.</li>
            <li><strong>Logical Grouping:</strong> Organizes disparate statements into bulleted takeaways.</li>
            <li><strong>Retention Optimization:</strong> Condensed by 65% for fast reading and recall.</li>
        </ul>
    `
};

function initSummarizerModule() {
    const srcTextBtn = document.getElementById('src-text-btn');
    const srcDocBtn = document.getElementById('src-doc-btn');
    const textContainer = document.getElementById('summarizer-text-container');
    const docContainer = document.getElementById('summarizer-doc-container');
    const generateBtn = document.getElementById('generate-summary-btn');
    const copyBtn = document.getElementById('copy-summary-btn');
    const outputArea = document.getElementById('summary-result-container');
    
    const emptyState = outputArea.querySelector('.summary-empty-state');
    const loadingState = document.getElementById('summary-loading');
    const resultBox = document.getElementById('summary-markdown');
    const textarea = document.getElementById('summarizer-textarea');
    const docSelect = document.getElementById('summarizer-doc-select');
    const sliderLength = document.getElementById('summary-length-slider');
    const lengthVal = document.getElementById('summary-length-val');

    let currentSource = 'text'; // or 'doc'

    // Source selection toggles
    srcTextBtn.addEventListener('click', () => {
        currentSource = 'text';
        srcTextBtn.classList.add('active');
        srcDocBtn.classList.remove('active');
        textContainer.classList.remove('hidden');
        docContainer.classList.add('hidden');
    });

    srcDocBtn.addEventListener('click', () => {
        currentSource = 'doc';
        srcDocBtn.classList.add('active');
        srcTextBtn.classList.remove('active');
        docContainer.classList.remove('hidden');
        textContainer.classList.add('hidden');
    });

    // Slider label updates
    sliderLength.addEventListener('input', (e) => {
        const val = e.target.value;
        if (val == 1) lengthVal.textContent = "Short";
        else if (val == 2) lengthVal.textContent = "Medium";
        else lengthVal.textContent = "Long / In-depth";
    });

    // Generate Action
    generateBtn.addEventListener('click', () => {
        // Validation
        if (currentSource === 'text' && textarea.value.trim().length < 20) {
            alert("Please paste note text containing at least 20 characters first.");
            return;
        }

        // Run UI simulation loading
        emptyState.classList.add('hidden');
        resultBox.classList.add('hidden');
        loadingState.classList.remove('hidden');

        setTimeout(() => {
            loadingState.classList.add('hidden');
            resultBox.classList.remove('hidden');

            let responseHTML = summaryTextDatabase.mitosis; // Default
            if (currentSource === 'text') {
                responseHTML = summaryTextDatabase.customText;
            } else {
                const selectedFile = docSelect.value;
                if (selectedFile !== 'mitosis') {
                    // Custom file summary placeholder
                    responseHTML = `
                        <h4>Summary: ${escapeHTML(selectedFile)}</h4>
                        <blockquote>AI processed document parameters: parsed file model loaded. Here is the custom text structural overview:</blockquote>
                        <h4>Core Material Bulletpoints</h4>
                        <ul>
                            <li>Analyzed specific conceptual models of ${escapeHTML(selectedFile)}.</li>
                            <li>Generated study targets for testing.</li>
                            <li>Suggested flashcard deck creation for review.</li>
                        </ul>
                    `;
                }
            }

            resultBox.innerHTML = responseHTML;
            
            // Increment token usage
            incrementTokenCredits(250);
        }, 2000);
    });

    // Copy to clipboard
    copyBtn.addEventListener('click', () => {
        if (resultBox.classList.contains('hidden') || !resultBox.innerText) {
            alert("No summary generated yet.");
            return;
        }
        navigator.clipboard.writeText(resultBox.innerText).then(() => {
            const icon = copyBtn.querySelector('i');
            copyBtn.innerHTML = '<i data-lucide="check" style="color: #10B981;"></i>';
            lucide.createIcons();
            
            setTimeout(() => {
                copyBtn.innerHTML = '<i data-lucide="copy"></i>';
                lucide.createIcons();
            }, 1500);
        });
    });
}

/* --------------------------------------------------------------------------
   QUIZ GENERATOR MODULE
   -------------------------------------------------------------------------- */
const quizQuestionsMitosis = [
    {
        q: "During which stage of mitosis do sister chromatids align along the cell's equator?",
        options: ["Prophase", "Metaphase", "Anaphase", "Telophase"],
        correctIndex: 1,
        feedback: "Metaphase is the stage where chromosomes line up at the equator plate under spindle tension."
    },
    {
        q: "What is the primary function of spindle fibers during cell division?",
        options: ["Synthesize structural proteins", "Replicate chromosomal DNA", "Pull sister chromatids apart", "Build the cell membrane walls"],
        correctIndex: 2,
        feedback: "Spindle fibers attach to the centromeres and pull sister chromatids to opposite poles during Anaphase."
    },
    {
        q: "Which of the following is NOT a phase of mitosis?",
        options: ["Interphase", "Prophase", "Anaphase", "Telophase"],
        correctIndex: 0,
        feedback: "Interphase is the resting/preparation stage where cell growth and DNA replication occurs; it is not part of mitosis itself."
    },
    {
        q: "In plant cell division, cytokinesis occurs through the formation of which structure?",
        options: ["Cleavage furrow", "Cell plate", "Centrosome wall", "Chiasma link"],
        correctIndex: 1,
        feedback: "Due to rigid cell walls, plant cells construct a cell plate along the middle to divide."
    },
    {
        q: "What is the correct chronological sequence of mitotic phases?",
        options: [
            "Prophase → Anaphase → Metaphase → Telophase",
            "Metaphase → Prophase → Anaphase → Telophase",
            "Prophase → Metaphase → Anaphase → Telophase",
            "Anaphase → Metaphase → Prophase → Telophase"
        ],
        correctIndex: 2,
        feedback: "The stages of mitosis in order are Prophase, Metaphase, Anaphase, and Telophase (commonly abbreviated as PMAT)."
    }
];

function initQuizModule() {
    const generateBtn = document.getElementById('btn-generate-quiz');
    const emptyState = document.getElementById('quiz-empty-state');
    const loadingState = document.getElementById('quiz-loading');
    const activePlay = document.getElementById('quiz-active-play');
    const resultsState = document.getElementById('quiz-results');

    const progressFill = document.getElementById('quiz-progress-fill');
    const qCounter = document.getElementById('quiz-q-counter');
    const qText = document.getElementById('quiz-question-text');
    const optionsList = document.getElementById('quiz-options-list');
    const btnNext = document.getElementById('quiz-btn-next');
    const btnPrev = document.getElementById('quiz-btn-prev');
    const scoreNum = document.getElementById('results-score');
    const scoreTotal = document.getElementById('results-total');
    const scorePercent = document.getElementById('results-percentage');
    const scoreFeedback = document.getElementById('results-feedback');

    // Control buttons inside score page
    const btnRetry = document.getElementById('quiz-btn-retry');
    const btnBackSettings = document.getElementById('quiz-btn-back-settings');

    let currentQuestionIndex = 0;
    let questions = [];
    let userAnswers = []; // stores indices of selected answers

    generateBtn.addEventListener('click', () => {
        // Trigger loading state
        emptyState.classList.add('hidden');
        resultsState.classList.add('hidden');
        activePlay.classList.add('hidden');
        loadingState.classList.remove('hidden');

        setTimeout(() => {
            loadingState.classList.add('hidden');
            activePlay.classList.remove('hidden');

            // Initialize Mitosis quiz questions
            questions = [...quizQuestionsMitosis];
            currentQuestionIndex = 0;
            userAnswers = new Array(questions.length).fill(null);

            loadQuestion(0);
            
            // Increment token credits
            incrementTokenCredits(300);
        }, 1800);
    });

    function loadQuestion(index) {
        currentQuestionIndex = index;
        const qData = questions[index];

        // Update HUD
        qCounter.textContent = `Question ${index + 1} of ${questions.length}`;
        const pct = ((index + 1) / questions.length) * 100;
        progressFill.style.width = pct + '%';

        // Set Question text
        qText.textContent = qData.q;

        // Render Options
        optionsList.innerHTML = '';
        qData.options.forEach((optText, optIndex) => {
            const optBtn = document.createElement('button');
            optBtn.className = 'quiz-option';
            
            // Check state (if user already answered)
            const answeredIndex = userAnswers[index];
            if (answeredIndex !== null) {
                if (optIndex === qData.correctIndex) {
                    optBtn.classList.add('correct');
                } else if (optIndex === answeredIndex) {
                    optBtn.classList.add('incorrect');
                }
                optBtn.disabled = true;
            }

            optBtn.innerHTML = `
                <span>${optText}</span>
                <span class="quiz-option-status-icon">
                    <i data-lucide="${optIndex === qData.correctIndex ? 'check' : 'x'}"></i>
                </span>
            `;
            
            if (answeredIndex === null) {
                optBtn.addEventListener('click', () => selectOption(optIndex));
            }

            optionsList.appendChild(optBtn);
        });

        // Set Nav buttons
        btnPrev.disabled = index === 0;
        if (index === questions.length - 1) {
            btnNext.innerHTML = 'Finish Test <i data-lucide="check"></i>';
        } else {
            btnNext.innerHTML = 'Next Question <i data-lucide="chevron-right"></i>';
        }
        lucide.createIcons();
    }

    function selectOption(optionIndex) {
        const qData = questions[currentQuestionIndex];
        userAnswers[currentQuestionIndex] = optionIndex;

        // Highlight options right away
        const optionButtons = optionsList.querySelectorAll('.quiz-option');
        optionButtons.forEach((btn, idx) => {
            btn.disabled = true; // Lock in answers
            if (idx === qData.correctIndex) {
                btn.classList.add('correct');
            } else if (idx === optionIndex) {
                btn.classList.add('incorrect');
            }
        });
        
        lucide.createIcons();
    }

    btnNext.addEventListener('click', () => {
        // Verify answer locked in
        if (userAnswers[currentQuestionIndex] === null) {
            alert("Please pick an option to proceed.");
            return;
        }

        if (currentQuestionIndex < questions.length - 1) {
            loadQuestion(currentQuestionIndex + 1);
        } else {
            showQuizResults();
        }
    });

    btnPrev.addEventListener('click', () => {
        if (currentQuestionIndex > 0) {
            loadQuestion(currentQuestionIndex - 1);
        }
    });

    function showQuizResults() {
        activePlay.classList.add('hidden');
        resultsState.classList.remove('hidden');

        // Calculate score
        let score = 0;
        questions.forEach((q, idx) => {
            if (userAnswers[idx] === q.correctIndex) {
                score++;
            }
        });

        scoreNum.textContent = score;
        scoreTotal.textContent = questions.length;
        
        const pct = Math.round((score / questions.length) * 100);
        scorePercent.textContent = `${pct}% Mastery`;

        // Customized text feedback
        if (pct === 100) {
            scoreFeedback.textContent = "Perfect score! You have completely mastered cell division structures and mitotic cycles.";
        } else if (pct >= 80) {
            scoreFeedback.textContent = "Excellent work! You have a solid grasp on Mitotic phases. Review metaphase details to hit 100%.";
        } else if (pct >= 50) {
            scoreFeedback.textContent = "Passing score. We suggest reviewing the study flashcards or asking the AI Tutor to clarify chromosome details.";
        } else {
            scoreFeedback.textContent = "Needs study. Upload your syllabus notes, generate a summary block, and try the practice test again.";
        }
        lucide.createIcons();
    }

    // Reset button events
    btnRetry.addEventListener('click', () => {
        resultsState.classList.add('hidden');
        activePlay.classList.remove('hidden');
        currentQuestionIndex = 0;
        userAnswers = new Array(questions.length).fill(null);
        loadQuestion(0);
    });

    btnBackSettings.addEventListener('click', () => {
        resultsState.classList.add('hidden');
        emptyState.classList.remove('hidden');
    });
}

/* --------------------------------------------------------------------------
   FLASHCARDS MODULE
   -------------------------------------------------------------------------- */
const flashcardDecks = {
    mitosis: [
        { term: "Centromere", definition: "The specialized region of DNA where two sister chromatids are linked during cell replication." },
        { term: "Cytokinesis", definition: "The cellular division of cytoplasm immediately following mitotic chromosome separation." },
        { term: "Anaphase", definition: "The mitotic phase where centromeres split and sister chromatids separate to polar ends of the spindle." },
        { term: "Chromatin", definition: "Decondensed, active DNA fibers woven with histone proteins typical during cell interphase." }
    ],
    algorithms: [
        { term: "Bubble Sort", definition: "A basic sorting algorithm that repeatedly steps through a list, compares adjacent items, and swaps if out of order. Time: O(n^2)." },
        { term: "Merge Sort", definition: "A divide-and-conquer stable sort that splits lists into halves, recursively sorts them, and merges them. Time: O(n log n)." },
        { term: "Quick Sort", definition: "An efficient partitioning sort that picks a pivot element, divides items, and resolves recursively. Average Time: O(n log n)." }
    ]
};

function initFlashcardsModule() {
    const deckItems = document.querySelectorAll('.deck-item');
    const playerTitle = document.getElementById('player-deck-title');
    const progressLabel = document.getElementById('player-progress-label');
    const cardEl = document.getElementById('flashcard-interactive-el');
    
    const cardFrontText = document.getElementById('card-front-text');
    const cardBackText = document.getElementById('card-back-text');
    const btnPrev = document.getElementById('card-btn-prev');
    const btnNext = document.getElementById('card-btn-next');
    
    // Stats count elements
    const easyStat = document.getElementById('fcard-stat-easy');
    const againStat = document.getElementById('fcard-stat-again');
    const gradeButtons = document.getElementById('card-grade-buttons').querySelectorAll('.btn-grade');

    let currentDeckKey = 'mitosis';
    let currentCardIndex = 0;
    let currentDeckList = [...flashcardDecks.mitosis];

    // Select Deck
    deckItems.forEach(item => {
        item.addEventListener('click', () => {
            deckItems.forEach(i => i.classList.remove('active'));
            item.classList.add('active');

            const key = item.getAttribute('data-deck-id');
            currentDeckKey = key;
            currentDeckList = [...flashcardDecks[key]];
            currentCardIndex = 0;

            playerTitle.textContent = item.querySelector('.deck-name').textContent;
            
            // Force card side back to front before changing text
            cardEl.classList.remove('flipped');
            setTimeout(() => {
                loadCard(0);
            }, 200);
        });
    });

    // Flip Card Action
    cardEl.addEventListener('click', () => {
        cardEl.classList.toggle('flipped');
    });

    // Nav control handlers
    btnNext.addEventListener('click', (e) => {
        e.stopPropagation(); // prevent flipping card when clicking nav buttons
        if (currentCardIndex < currentDeckList.length - 1) {
            changeCardIndex(currentCardIndex + 1);
        } else {
            // Loop back to start
            changeCardIndex(0);
        }
    });

    btnPrev.addEventListener('click', (e) => {
        e.stopPropagation();
        if (currentCardIndex > 0) {
            changeCardIndex(currentCardIndex - 1);
        } else {
            // Loop to end
            changeCardIndex(currentDeckList.length - 1);
        }
    });

    function changeCardIndex(index) {
        cardEl.classList.remove('flipped');
        // Let flip transition finish before changing texts
        setTimeout(() => {
            loadCard(index);
        }, 200);
    }

    function loadCard(index) {
        currentCardIndex = index;
        const cardData = currentDeckList[index];

        cardFrontText.textContent = cardData.term;
        cardBackText.textContent = cardData.definition;
        progressLabel.textContent = `Card ${index + 1} of ${currentDeckList.length}`;
    }

    // Grade Score click simulator
    gradeButtons.forEach(btn => {
        btn.addEventListener('click', (e) => {
            e.stopPropagation();
            const grade = btn.getAttribute('data-grade');
            
            if (grade === 'easy') {
                easyStat.textContent = parseInt(easyStat.textContent) + 1;
                // Auto progress on success after delay
                setTimeout(() => {
                    btnNext.click();
                }, 400);
            } else {
                againStat.textContent = parseInt(againStat.textContent) + 1;
            }
            
            // Animate button click micro-feedback
            btn.style.transform = 'scale(0.95)';
            setTimeout(() => btn.style.transform = 'none', 150);

            // Credits increments
            incrementTokenCredits(20);
        });
    });
}
