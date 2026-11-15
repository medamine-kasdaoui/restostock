import type {Metadata} from 'next';
import './globals.css';
export const metadata:Metadata={title:'RestoStock — Finance & pilotage',description:'Module de démonstration Finance, reporting et aide à la décision'};
export default function RootLayout({children}:{children:React.ReactNode}){return <html lang="fr"><body>{children}</body></html>}
