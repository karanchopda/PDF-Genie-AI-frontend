import React, { useState, useEffect } from "react";
import { Analytics } from "@vercel/analytics/react";
import LoginPage from "./components/LoginPage";
import SignupPage from "./components/SignupPage";
import ChatPage from "./components/Chat";

const App = () => {
  const [authPage, setAuthPage] = useState('login');
  const [user, setUser] = useState(null);

  useEffect(() => {
    const savedUser = sessionStorage.getItem('currentUser');
    const token = sessionStorage.getItem('authToken');
    if (savedUser && token) {
      const userData = JSON.parse(savedUser);
      setUser(userData);
    }
  }, []);

  const handleLogin = (userData) => {
    setUser(userData);
    sessionStorage.setItem('currentUser', JSON.stringify(userData));
  };

  const handleSignup = (userData) => {
    setUser(userData);
    sessionStorage.setItem('currentUser', JSON.stringify(userData));
  };

  const handleLogout = () => {
    setUser(null);
    sessionStorage.removeItem('currentUser');
    sessionStorage.removeItem('authToken');
    setAuthPage('login');
  };

  if (!user) {
    return (
      <>
        {authPage === 'login' ? 
          <LoginPage 
            onSwitchToSignup={() => setAuthPage('signup')} 
            onLogin={handleLogin} 
          /> : 
          <SignupPage 
            onSwitchToLogin={() => setAuthPage('login')} 
            onSignup={handleSignup} 
          />
        }
        <Analytics />
      </>
    );
  }

  return (
    <>
      <ChatPage user={user} onLogout={handleLogout} />
      <Analytics />
    </>
  );
};

export default App;