import { AccountPage } from "@/features/account/account-page";

export const metadata = { title: "Conta · EnsinaMath" };

export default async function Page({ searchParams }: { searchParams: Promise<{ estado?: string }> }) {
  const { estado } = await searchParams;
  return <AccountPage notice={estado} />;
}
