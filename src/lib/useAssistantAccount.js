import {useEffect, useState} from 'react';
import {festappClient} from './festappSession.js';

export function useAssistantAccount(enabled) {
  const [account, setAccount] = useState(festappClient ? null : 'local');
  useEffect(() => {
    if (!enabled || !festappClient) return;
    const {data: subscription} = festappClient.auth.onAuthStateChange((_event, session) => {
      setAccount(session?.user?.id ?? null);
    });
    return () => subscription.subscription.unsubscribe();
  }, [enabled]);
  return account;
}
