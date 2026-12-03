import {useEffect, useState} from 'react';
import {assistantClient} from './assistantSession.js';

export function useAssistantAccount(enabled) {
  const [account, setAccount] = useState(assistantClient ? null : 'local');
  useEffect(() => {
    if (!enabled || !assistantClient) return;
    const {data: subscription} = assistantClient.auth.onAuthStateChange((_event, session) => {
      setAccount(session?.user?.id ?? null);
    });
    return () => subscription.subscription.unsubscribe();
  }, [enabled]);
  return account;
}
