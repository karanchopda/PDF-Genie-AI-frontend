import React, { useState, useRef, useEffect } from "react";
import ReactMarkdown from "react-markdown";
import {
  Upload, Send, FileText, MessageCircle, Loader2, X, Paperclip,
  Plus, Menu, User, Bot, Trash2, Moon, Sun, LogOut, RefreshCw, Mic, Volume2, VolumeX
} from "lucide-react";

const ChatPage = ({ user, onLogout }) => {
  const [chats, setChats] = useState([]);
  const [currentChatId, setCurrentChatId] = useState(null);
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState("");
  const [files, setFiles] = useState([]);
  const [loading, setLoading] = useState({ chats: true, messages: false, send: false, upload: false });
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [streaming, setStreaming] = useState("");
  const [darkMode, setDarkMode] = useState(false);
  const [isListening, setIsListening] = useState(false);
  const [copiedMessageId, setCopiedMessageId] = useState(null);
  const [speakingMessageId, setSpeakingMessageId] = useState(null);

  const fileInputRef = useRef(null);
  const messagesEndRef = useRef(null);
  const textareaRef = useRef(null);
  const recognitionRef = useRef(null);
  const speechSynthesisRef = useRef(null);

  const BACKEND = "http://localhost:5000";

  useEffect(() => {
    if ('webkitSpeechRecognition' in window || 'SpeechRecognition' in window) {
      const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
      recognitionRef.current = new SpeechRecognition();
      recognitionRef.current.continuous = false;
      recognitionRef.current.interimResults = true;
      recognitionRef.current.lang = 'en-US';

      recognitionRef.current.onresult = (event) => {
        let interimTranscript = '';
        let finalTranscript = '';

        for (let i = event.resultIndex; i < event.results.length; i++) {
          const transcript = event.results[i][0].transcript;
          if (event.results[i].isFinal) {
            finalTranscript += transcript + ' ';
          } else {
            interimTranscript += transcript;
          }
        }

        if (finalTranscript) {
          setInput(prev => prev + finalTranscript);
        }
      };

      recognitionRef.current.onerror = (event) => {
        console.error('Speech recognition error:', event.error);
        setIsListening(false);
      };

      recognitionRef.current.onend = () => {
        setIsListening(false);
      };

      recognitionRef.current.onspeechend = () => {
        recognitionRef.current.stop();
        setIsListening(false);
      };
    }

    return () => {
      if (recognitionRef.current) {
        recognitionRef.current.stop();
      }
      if (speechSynthesisRef.current) {
        window.speechSynthesis.cancel();
      }
    };
  }, []);

  const toggleVoiceRecording = () => {
    if (!recognitionRef.current) {
      addMessage("error", "Speech recognition is not supported in your browser");
      return;
    }

    if (isListening) {
      recognitionRef.current.stop();
      setIsListening(false);
    } else {
      recognitionRef.current.start();
      setIsListening(true);
    }
  };

  const toggleTextToSpeech = (messageId, content) => {
    if (!window.speechSynthesis) {
      addMessage("error", "Text-to-speech is not supported in your browser");
      return;
    }

    if (speakingMessageId === messageId) {
      window.speechSynthesis.cancel();
      setSpeakingMessageId(null);
      return;
    }

    if (speakingMessageId !== null) {
      window.speechSynthesis.cancel();
    }

    const plainText = content.replace(/[#*`_~\[\]()]/g, '').replace(/\n+/g, ' ');
    
    const utterance = new SpeechSynthesisUtterance(plainText);
    utterance.rate = 1.0;
    utterance.pitch = 1.0;
    utterance.volume = 1.0;

    utterance.onstart = () => {
      setSpeakingMessageId(messageId);
    };

    utterance.onend = () => {
      setSpeakingMessageId(null);
    };

    utterance.onerror = (event) => {
      console.error('Speech synthesis error:', event);
      setSpeakingMessageId(null);
      if (event.error !== 'canceled' && event.error !== 'interrupted') {
        addMessage("error", "Failed to read message aloud");
      }
    };

    speechSynthesisRef.current = utterance;
    window.speechSynthesis.speak(utterance);
  };

  const getHeaders = (isFormData = false) => {
    const token = sessionStorage.getItem("authToken") || localStorage.getItem("authToken");
    const headers = { Authorization: `Bearer ${token}` };
    if (!isFormData) headers["Content-Type"] = "application/json";
    return headers;
  };

  const apiCall = async (url, options = {}) => {
    try {
      const res = await fetch(`${BACKEND}${url}`, {
        ...options,
        headers: { ...getHeaders(options.body instanceof FormData), ...options.headers },
      });
      
      if (res.status === 401) {
        sessionStorage.removeItem("authToken");
        localStorage.removeItem("authToken");
        onLogout();
        throw new Error("Session expired");
      }
      
      if (!res.ok) throw new Error(`Request failed: ${res.status}`);
      return await res.json();
    } catch (err) {
      console.error("API Error:", err);
      throw err;
    }
  };

  useEffect(() => {
    if (user) {
      loadChats();
      loadFiles();
    }
  }, [user]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, streaming]);

  useEffect(() => {
    if (textareaRef.current) {
      textareaRef.current.style.height = "auto";
      textareaRef.current.style.height = Math.min(textareaRef.current.scrollHeight, 120) + "px";
    }
  }, [input]);

  const loadChats = async () => {
    setLoading(prev => ({ ...prev, chats: true }));
    try {
      const { chats: data } = await apiCall("/api/chats");
      setChats(data || []);
      if (data?.length > 0) loadChat(data[0].id);
      else createChat();
    } catch (err) {
      addMessage("error", "Failed to load chats");
    } finally {
      setLoading(prev => ({ ...prev, chats: false }));
    }
  };

  const loadFiles = async () => {
    try {
      const { files: data } = await apiCall("/api/files");
      setFiles(data?.map(f => ({ id: f.file_id, name: f.name, size: f.size, uploadedAt: new Date(f.uploaded_at) })) || []);
    } catch (err) {
      addMessage("error", "Failed to load files");
    }
  };

  const loadChat = async (id) => {
    if (!id) return;
    setCurrentChatId(id);
    setLoading(prev => ({ ...prev, messages: true }));
    setMessages([]);
    setInput("");
    setStreaming("");

    try {
      const { messages: data } = await apiCall(`/api/chats/${id}/messages`);
      setMessages(data?.map(m => ({ id: m.id, type: m.role, content: m.content, createdAt: new Date(m.created_at) })) || []);
    } catch (err) {
      addMessage("error", "Failed to load messages");
    } finally {
      setLoading(prev => ({ ...prev, messages: false }));
    }
  };

  const createChat = async () => {
    try {
      const { chat } = await apiCall("/api/chats", {
        method: "POST",
        body: JSON.stringify({ title: "New Chat", pdfId: files[0]?.id }),
      });
      setChats(prev => [chat, ...prev]);
      setCurrentChatId(chat.id);
      setMessages([]);
    } catch (err) {
      addMessage("error", "Failed to create chat");
    }
  };

  const deleteChat = async (id, e) => {
    e?.stopPropagation();
    try {
      await apiCall(`/api/chats/${id}`, { method: "DELETE" });
      const remaining = chats.filter(c => c.id !== id);
      setChats(remaining);
      if (currentChatId === id) {
        remaining.length > 0 ? loadChat(remaining[0].id) : createChat();
      }
    } catch (err) {
      addMessage("error", "Failed to delete chat");
    }
  };

  const handleUpload = async (e) => {
    const uploadFiles = Array.from(e.target.files);
    if (!uploadFiles.length) return;

    setLoading(prev => ({ ...prev, upload: true }));

    for (const file of uploadFiles) {
      if (file.type !== "application/pdf") {
        addMessage("error", `"${file.name}" is not a PDF`);
        continue;
      }

      try {
        const formData = new FormData();
        formData.append("pdf", file);
        const { fileId } = await apiCall("/api/upload-pdf", { method: "POST", body: formData });
        setFiles(prev => [...prev, { id: fileId, name: file.name, size: file.size, uploadedAt: new Date() }]);
        addMessage("system", `Uploaded "${file.name}"`);
      } catch (err) {
        addMessage("error", `Failed to upload "${file.name}"`);
      }
    }

    setLoading(prev => ({ ...prev, upload: false }));
    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  const simulateStream = (text, callback) => {
    setStreaming("");
    const words = text.split(" ");
    let i = 0;
    const interval = setInterval(() => {
      if (i < words.length) {
        setStreaming(prev => (i === 0 ? words[i] : `${prev} ${words[i]}`));
        i++;
      } else {
        clearInterval(interval);
        setStreaming("");
        callback();
      }
    }, 40);
  };

  const sendMessage = async () => {
    if (!input.trim() || loading.send || !files.length) {
      if (!files.length) addMessage("error", "Upload a PDF first");
      return;
    }

    if (isListening && recognitionRef.current) {
      recognitionRef.current.stop();
      setIsListening(false);
    }

    if (speakingMessageId !== null) {
      window.speechSynthesis.cancel();
      setSpeakingMessageId(null);
    }

    const userMsg = input;
    addMessage("user", userMsg);
    setInput("");
    setLoading(prev => ({ ...prev, send: true }));

    try {
      const { answer, chatId } = await apiCall("/api/chat", {
        method: "POST",
        body: JSON.stringify({ message: userMsg, fileIds: files.map(f => f.id), chatId: currentChatId }),
      });

      if (chatId && chatId !== currentChatId) {
        await loadChats();
        setCurrentChatId(chatId);
      } else {
        setChats(prev => prev.map(c => c.id === currentChatId ? { ...c, updated_at: new Date().toISOString(), title: c.messages?.length === 0 ? userMsg.substring(0, 50) : c.title } : c).sort((a, b) => new Date(b.updated_at) - new Date(a.updated_at)));
      }

      simulateStream(answer || "No content found", () => addMessage("assistant", answer || "No content found"));
    } catch (err) {
      addMessage("error", err.message || "Failed to get response");
    } finally {
      setLoading(prev => ({ ...prev, send: false }));
    }
  };

  const removeFile = async (id) => {
    try {
      await apiCall(`/api/files/${id}`, { method: "DELETE" });
      setFiles(prev => prev.filter(f => f.id !== id));
      addMessage("system", "Document removed");
    } catch (err) {
      addMessage("error", "Failed to remove document");
    }
  };

  const addMessage = (type, content) => {
    setMessages(prev => [...prev, { id: Date.now(), type, content, createdAt: new Date() }]);
  };

  const copyToClipboard = async (text, messageId) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedMessageId(messageId);
      setTimeout(() => setCopiedMessageId(null), 1500);
    } catch (err) {
      console.error('Failed to copy:', err);
    }
  };

  const formatDate = (date) => {
    const diff = Date.now() - new Date(date).getTime();
    const mins = Math.floor(diff / 60000);
    const hours = Math.floor(diff / 3600000);
    const days = Math.floor(diff / 86400000);
    if (mins < 1) return "Just now";
    if (mins < 60) return `${mins}m ago`;
    if (hours < 24) return `${hours}h ago`;
    if (days < 7) return `${days}d ago`;
    return new Date(date).toLocaleDateString();
  };

  const theme = darkMode ? "bg-black text-white" : "bg-white text-black";
  const themeInverse = darkMode ? "bg-white text-black" : "bg-black text-white";

  const markdownComponents = {
    p: ({ children }) => (
      <p className="mb-3 last:mb-0 leading-7">{children}</p>
    ),
    h1: ({ children }) => (
      <h1 className={`text-2xl font-bold mb-3 mt-4 ${darkMode ? 'text-gray-100' : 'text-gray-900'}`}>{children}</h1>
    ),
    h2: ({ children }) => (
      <h2 className={`text-xl font-bold mb-2 mt-3 ${darkMode ? 'text-gray-100' : 'text-gray-900'}`}>{children}</h2>
    ),
    h3: ({ children }) => (
      <h3 className={`text-lg font-semibold mb-2 mt-3 ${darkMode ? 'text-gray-200' : 'text-gray-800'}`}>{children}</h3>
    ),
    ul: ({ children }) => (
      <ul className="list-disc list-inside mb-3 space-y-1">{children}</ul>
    ),
    ol: ({ children }) => (
      <ol className="list-decimal list-inside mb-3 space-y-1">{children}</ol>
    ),
    li: ({ children }) => (
      <li className="leading-7">{children}</li>
    ),
    code: ({ inline, children }) => (
      inline ? (
        <code className={`${darkMode ? 'bg-zinc-700 text-gray-200' : 'bg-gray-200 text-gray-800'} px-1.5 py-0.5 rounded text-sm font-mono`}>
          {children}
        </code>
      ) : (
        <code className={`block ${darkMode ? 'bg-zinc-700 text-gray-200' : 'bg-gray-200 text-gray-800'} p-3 rounded-lg mb-3 text-sm font-mono overflow-x-auto`}>
          {children}
        </code>
      )
    ),
    pre: ({ children }) => (
      <pre className="mb-3">{children}</pre>
    ),
    blockquote: ({ children }) => (
      <blockquote className={`border-l-4 ${darkMode ? 'border-zinc-600 bg-zinc-800' : 'border-gray-400 bg-gray-100'} pl-4 py-2 mb-3 italic`}>
        {children}
      </blockquote>
    ),
    a: ({ href, children }) => (
      <a href={href} target="_blank" rel="noopener noreferrer" className={`${darkMode ? 'text-blue-400 hover:text-blue-300' : 'text-blue-600 hover:text-blue-700'} underline`}>
        {children}
      </a>
    ),
    strong: ({ children }) => (
      <strong className="font-bold">{children}</strong>
    ),
    em: ({ children }) => (
      <em className="italic">{children}</em>
    ),
  };

  return (
    <div className={`flex h-screen overflow-hidden ${theme}`}>
      <div className={`${sidebarOpen ? "w-80" : "w-0"} ${darkMode ? "bg-zinc-800 border-zinc-700" : "bg-gray-50 border-gray-200"} border-r flex flex-col transition-all duration-300 overflow-hidden`}>
        <div className={`p-4 border-b ${darkMode ? "border-zinc-800" : "border-gray-200"}`}>
          <button onClick={createChat} className={`w-full flex items-center justify-center px-4 py-3 ${themeInverse} rounded-lg transition-all font-medium hover:opacity-80`}>
            <Plus className="w-4 h-4 mr-2" />New Chat
          </button>
        </div>

        <div className={`px-4 py-4 border-b ${darkMode ? "border-zinc-800" : "border-gray-200"}`}>
          <label className={`w-full flex items-center justify-center px-4 py-3 ${darkMode ? "bg-zinc-700 hover:bg-zinc-600" : "bg-gray-200 hover:bg-gray-300"} rounded-lg transition-all cursor-pointer font-medium`}>
            {loading.upload ? <><Loader2 className="w-4 h-4 mr-2 animate-spin" />Uploading...</> : <><Upload className="w-4 h-4 mr-2" />Upload PDF</>}
            <input ref={fileInputRef} type="file" accept=".pdf" multiple onChange={handleUpload} className="hidden" disabled={loading.upload} />
          </label>
        </div>

        <div className="flex-1 overflow-y-auto px-4 py-4">
          {loading.chats ? (
            <div className="flex justify-center py-8"><Loader2 className="w-6 h-4 animate-spin text-gray-400" /></div>
          ) : chats.length > 0 ? (
            <>
              <div className={`text-xs ${darkMode ? "text-gray-500" : "text-gray-600"} mb-3 font-semibold uppercase`}>Chats ({chats.length})</div>
              <div className="space-y-2">
                {chats.map(chat => (
                  <div key={chat.id} onClick={() => loadChat(chat.id)} className={`${darkMode ? "hover:bg-zinc-800" : "hover:bg-gray-200"} rounded-lg p-3 cursor-pointer transition-all group ${currentChatId === chat.id ? (darkMode ? "bg-zinc-800 ring-2 ring-white" : "bg-gray-200 ring-2 ring-black") : ""}`}>
                    <div className="flex items-start justify-between">
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center mb-1">
                          <MessageCircle className="w-3.5 h-3.5 mr-2 flex-shrink-0" />
                          <span className="text-sm font-medium truncate">{chat.title}</span>
                        </div>
                        <span className={`text-xs ${darkMode ? "text-gray-600" : "text-gray-500"}`}>{formatDate(chat.updated_at)}</span>
                      </div>
                      <button onClick={(e) => deleteChat(chat.id, e)} className={`ml-2 ${darkMode ? "text-gray-500 hover:text-red-400" : "text-gray-400 hover:text-red-600"} p-1 rounded transition-colors`}>
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </>
          ) : (
            <div className="text-center py-8 text-gray-500">
              <MessageCircle className="w-8 h-8 mx-auto mb-2 opacity-50" />
              <p className="text-sm">No chats yet</p>
            </div>
          )}
        </div>

        {files.length > 0 && (
          <div className={`px-4 py-4 border-t ${darkMode ? "border-zinc-800" : "border-gray-200"}`}>
            <div className={`text-xs ${darkMode ? "text-gray-500" : "text-gray-600"} mb-3 font-semibold uppercase`}>Documents ({files.length})</div>
            <div className="space-y-2 max-h-48 overflow-y-auto">
              {files.map(file => (
                <div key={file.id} className={`${darkMode ? "bg-zinc-800 border-zinc-700" : "bg-white border-gray-300"} rounded-lg p-2 border group`}>
                  <div className="flex items-center justify-between">
                    <div className="flex-1 flex items-center min-w-0">
                      <FileText className="w-3 h-3 mr-1.5 flex-shrink-0 text-gray-400" />
                      <span className="text-xs font-medium truncate">{file.name}</span>
                    </div>
                    <button onClick={() => removeFile(file.id)} className={`ml-1 ${darkMode ? "text-gray-500 hover:text-red-400" : "text-gray-400 hover:text-red-600"} p-0.5 opacity-0 group-hover:opacity-100 transition-opacity`}>
                      <X className="w-3 h-3" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        <div className={`p-4 border-t ${darkMode ? "border-zinc-800" : "border-gray-200"}`}>
          <div className="flex items-center justify-between">
            <div className="flex items-center space-x-3 flex-1 min-w-0">
              <div className={`w-10 h-10 ${themeInverse} rounded-full flex items-center justify-center flex-shrink-0`}>
                <span className="font-bold text-sm">{user.name.charAt(0).toUpperCase()}</span>
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-sm font-semibold truncate">{user.name}</p>
                <p className={`text-xs ${darkMode ? "text-gray-500" : "text-gray-600"} truncate`}>{user.email}</p>
              </div>
            </div>
            <button onClick={onLogout} className={`p-2 ${darkMode ? "hover:bg-zinc-800" : "hover:bg-gray-200"} rounded-lg transition-all`} title="Logout">
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>

      <div className="flex-1 flex flex-col min-w-0">
        <div className={`${darkMode ? "bg-zinc-900 border-zinc-800" : "bg-white border-gray-200"} border-b px-4 py-3 flex items-center justify-between`}>
          <div className="flex items-center">
            <button onClick={() => setSidebarOpen(!sidebarOpen)} className={`p-2 ${darkMode ? "hover:bg-zinc-800" : "hover:bg-gray-100"} rounded-lg mr-3 transition-colors`}>
              <Menu className="w-5 h-5" />
            </button>
            <MessageCircle className="w-5 h-5 mr-2" />
            <h1 className="text-lg font-semibold">PDF Genie AI</h1>
          </div>
          <div className="flex items-center space-x-2">
            <button onClick={loadChats} className={`p-2.5 ${darkMode ? "bg-white/10 hover:bg-white/20" : "bg-black/10 hover:bg-black/20"} rounded-lg transition-all`} title="Refresh">
              <RefreshCw className="w-5 h-5" />
            </button>
            <button onClick={() => setDarkMode(!darkMode)} className={`p-2.5 ${darkMode ? "bg-white/10 hover:bg-white/20" : "bg-black/10 hover:bg-black/20"} rounded-lg transition-all`}>
              {darkMode ? <Sun className="w-5 h-5" /> : <Moon className="w-5 h-5" />}
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto">
          {loading.messages ? (
            <div className="flex items-center justify-center h-full"><Loader2 className="w-8 h-8 animate-spin text-gray-400" /></div>
          ) : messages.length === 0 && !streaming ? (
            <div className="flex items-center justify-center h-full p-4">
              <div className="text-center">
                <MessageCircle className="w-12 h-12 mx-auto mb-4" />
                <h3 className="text-2xl font-semibold mb-2">Welcome, {user.name}!</h3>
                <p className={darkMode ? "text-gray-500" : "text-gray-600"}>Upload PDFs and ask questions</p>
              </div>
            </div>
          ) : (
            <div>
              {messages.map(msg => (
                <div key={msg.id} className={`px-8 py-6 ${msg.type === "user" ? (darkMode ? "bg-zinc-900" : "bg-gray-50") : ""} group`}>
                  <div className="max-w-4xl mx-auto flex space-x-4">
                    <div className={`w-8 h-8 rounded-full flex items-center justify-center flex-shrink-0 ${msg.type === "user" ? themeInverse : msg.type === "error" ? "bg-red-600" : msg.type === "system" ? "bg-green-600" : (darkMode ? "bg-zinc-800" : "bg-gray-200")}`}>
                      {msg.type === "user" ? <User className="w-4 h-4" /> : <Bot className={`w-4 h-4 ${msg.type === "error" || msg.type === "system" ? "text-white" : ""}`} />}
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className={`font-semibold mb-2 text-sm ${msg.type === "error" ? "text-red-600" : msg.type === "system" ? "text-green-600" : (darkMode ? "text-gray-300" : "text-gray-700")}`}>
                        {msg.type === "user" ? user.name : msg.type === "error" ? "Error" : msg.type === "system" ? "System" : "PDF Genie"}
                      </div>
                      <div className={`text-[15px] ${msg.type === "error" ? "text-red-700" : msg.type === "system" ? "text-green-700" : (darkMode ? "text-gray-400" : "text-gray-800")}`}>
                        {msg.type === "assistant" ? (
                          <ReactMarkdown components={markdownComponents}>
                            {msg.content}
                          </ReactMarkdown>
                        ) : (
                          <p className="leading-7">{msg.content}</p>
                        )}
                      </div>
                      {msg.type === "assistant" && (
                        <div className="mt-3 flex items-center gap-2">
                          <button
                            onClick={() => copyToClipboard(msg.content, msg.id)}
                            className={`
                              flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-medium
                              transition-all duration-200
                              ${darkMode 
                                ? 'bg-zinc-800 hover:bg-zinc-700 text-gray-300 border border-zinc-700' 
                                : 'bg-gray-100 hover:bg-gray-200 text-gray-700 border border-gray-300'
                              }
                              opacity-0 group-hover:opacity-100
                              ${speakingMessageId === msg.id ? 'opacity-100 animate-pulse' : ''}
                            `}
                          >
                            {speakingMessageId === msg.id ? (
                              <>
                                <VolumeX className="w-3.5 h-3.5" />
                                <span>Stop</span>
                              </>
                            ) : (
                              <>
                                <Volume2 className="w-3.5 h-3.5" />
                                <span>Listen</span>
                              </>
                            )}
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              ))}
              {streaming && (
                <div className="px-8 py-6">
                  <div className="max-w-4xl mx-auto flex space-x-4">
                    <div className={`w-8 h-8 ${darkMode ? "bg-zinc-800" : "bg-gray-200"} rounded-full flex items-center justify-center flex-shrink-0`}>
                      <Bot className="w-4 h-4" />
                    </div>
                    <div className="flex-1">
                      <div className={`font-semibold mb-2 text-sm ${darkMode ? "text-gray-300" : "text-gray-700"}`}>PDF Genie</div>
                      <div className={`text-[15px] ${darkMode ? "text-gray-400" : "text-gray-800"}`}>
                        <ReactMarkdown components={markdownComponents}>
                          {streaming}
                        </ReactMarkdown>
                        <span className={`inline-block w-0.5 h-5 ${darkMode ? "bg-gray-400" : "bg-gray-800"} ml-1 animate-pulse align-middle`}></span>
                      </div>
                    </div>
                  </div>
                </div>
              )}
              {loading.send && !streaming && (
                <div className="px-8 py-6">
                  <div className="max-w-4xl mx-auto flex space-x-4">
                    <div className={`w-8 h-8 ${darkMode ? "bg-zinc-800" : "bg-gray-200"} rounded-full flex items-center justify-center`}>
                      <Bot className="w-4 h-4" />
                    </div>
                    <div>
                      <div className={`font-semibold mb-2 text-sm ${darkMode ? "text-gray-300" : "text-gray-700"}`}>PDF Genie</div>
                      <div className="flex items-center space-x-2">
                        <div className="flex space-x-1.5">
                          {[0, 0.15, 0.3].map((delay, i) => (
                            <div key={i} className={`w-2 h-2 ${darkMode ? "bg-gray-500" : "bg-gray-400"} rounded-full animate-bounce`} style={{ animationDelay: `${delay}s` }}></div>
                          ))}
                        </div>
                        <span className={`text-sm ${darkMode ? "text-gray-500" : "text-gray-600"}`}>Analyzing...</span>
                      </div>
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}
          <div ref={messagesEndRef} />
        </div>

        <div className={`${darkMode ? "bg-zinc-900 border-zinc-800" : "bg-white border-gray-200"} border-t px-8 py-4`}>
          <div className="max-w-4xl mx-auto">
            <div className={`relative ${darkMode ? "bg-zinc-800 border-zinc-700" : "bg-white border-gray-300"} rounded-lg border`}>
              <div className="flex items-end">
                <label className={`p-3 cursor-pointer ${darkMode ? "text-gray-400 hover:text-gray-200" : "text-gray-500 hover:text-gray-700"} transition-colors`}>
                  <Paperclip className="w-5 h-5" />
                  <input type="file" accept=".pdf" multiple onChange={handleUpload} className="hidden" disabled={loading.upload} />
                </label>
                <textarea
                  ref={textareaRef}
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  onKeyPress={(e) => e.key === "Enter" && !e.shiftKey && (e.preventDefault(), sendMessage())}
                  placeholder={files.length ? "Message PDF Genie..." : "Upload a PDF first..."}
                  className={`flex-1 ${darkMode ? "bg-transparent text-gray-100 placeholder-gray-600" : "bg-transparent placeholder-gray-500"} border-0 resize-none focus:ring-0 focus:outline-none py-3 px-2 max-h-32`}
                  rows={1}
                  disabled={!files.length || loading.send}
                />
                <button 
                  onClick={toggleVoiceRecording}
                  disabled={!files.length || loading.send}
                  className={`p-3 transition-all ${
                    isListening 
                      ? 'text-red-500 animate-pulse' 
                      : darkMode 
                        ? "text-gray-400 hover:text-white disabled:text-gray-600" 
                        : "text-gray-500 hover:text-black disabled:text-gray-400"
                  } disabled:cursor-not-allowed`}
                  title={isListening ? "Stop recording" : "Start voice input"}
                >
                  {isListening ? (
                    <div className="relative">
                      <Mic className="w-5 h-5" />
                      <div className="absolute inset-0 rounded-full bg-red-500 opacity-25 animate-ping"></div>
                    </div>
                  ) : (
                    <Mic className="w-5 h-5" />
                  )}
                </button>
                <button onClick={sendMessage} disabled={!input.trim() || loading.send || !files.length} className={`p-3 ${darkMode ? "text-gray-400 hover:text-white disabled:text-gray-600" : "text-gray-500 hover:text-black disabled:text-gray-400"} disabled:cursor-not-allowed transition-colors`}>
                  <Send className="w-5 h-5" />
                </button>
              </div>
            </div>
            <p className={`text-xs ${darkMode ? "text-gray-600" : "text-gray-500"} text-center mt-2`}>
              PDF Genie can make mistakes. Check important info.
              {isListening && <span className="text-red-500 ml-2">● Recording...</span>}
            </p>
          </div>
        </div>
      </div>
    </div>
  );
};

export default ChatPage; 