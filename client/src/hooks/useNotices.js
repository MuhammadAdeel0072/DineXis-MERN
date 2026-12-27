import { createContext, useContext } from 'react';

export const NoticeContext = createContext({ notices: [], unread: 0, pages: 1 });

/** What the restaurant told this customer. */
export const useNotices = () => useContext(NoticeContext);
