
import { useState, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';

export function useChatSelection() {
  const { chatId } = useParams<{ chatId: string }>();
  const navigate = useNavigate();
  const [selectedChat, setSelectedChat] = useState<string | null>(chatId || null);
  const [viewMode, setViewMode] = useState<'list' | 'grid'>('list');
  const [activeTab, setActiveTab] = useState<'personal' | 'groups'>('personal');
  const [showCreateGroup, setShowCreateGroup] = useState(false);
  const [showJoinGroup, setShowJoinGroup] = useState(false);

  // Effect to sync URL params with selected chat
  useEffect(() => {
    if (chatId && chatId !== selectedChat) {
      setSelectedChat(chatId);
    }
  }, [chatId, selectedChat]);

  const selectChat = (nextChatId: string, isGroup = false) => {
    setSelectedChat(nextChatId);
    setActiveTab(isGroup ? 'groups' : 'personal');

    const targetPath = `/dashboard/messages?chat=${encodeURIComponent(nextChatId)}`;
    if (`${window.location.pathname}${window.location.search}` !== targetPath) {
      navigate(targetPath);
    }
    return nextChatId;
  };

  return {
    selectedChat,
    setSelectedChat,
    viewMode,
    setViewMode,
    activeTab,
    setActiveTab,
    showCreateGroup,
    setShowCreateGroup,
    showJoinGroup,
    setShowJoinGroup,
    selectChat
  };
}
