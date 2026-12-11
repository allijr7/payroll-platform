import { redirect } from 'next/navigation'

// A dashboard comes later; for now the employee list is the home page
export default function HomePage() {
  redirect('/employees')
}
