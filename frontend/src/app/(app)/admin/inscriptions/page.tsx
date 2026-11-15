import type { Metadata } from "next";
import { RegistrationAdmin } from "@/components/onboarding/RegistrationAdmin";
import { PageHeader,Forbidden } from "@/components/ui/States";
import { requireMe } from "@/lib/api-server";
export const metadata:Metadata={title:'Inscriptions professionnelles'};
export default async function Page(){const me=await requireMe();if(!me.user.isPlatformAdmin)return <Forbidden/>;return <><PageHeader title="Inscriptions professionnelles" description="Examinez les nouvelles demandes et suivez l’envoi des e-mails jusqu’à l’activation."/><RegistrationAdmin/></>}
