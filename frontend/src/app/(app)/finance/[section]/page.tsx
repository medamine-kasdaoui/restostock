import {notFound} from 'next/navigation';import {FinancePage} from '@/components/finance/FinancePage';import {financeTabs} from '@/lib/finance';
export default async function Page({params}:{params:Promise<{section:string}>}){const {section}=await params;if(!financeTabs.some(t=>t[0]===section))notFound();return <FinancePage section={section}/>}
