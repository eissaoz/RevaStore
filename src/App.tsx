import { About } from './pages/About'
import { CreatorsPage } from './pages/CreatorsPage'
import { Explore } from './pages/Explore'
import { Home } from './pages/Home'
import { NotFound } from './pages/NotFound'
import { Orders } from './pages/Orders'
import { Shoppers } from './pages/Shoppers'
import { lazy, Suspense } from 'react'
import { SellerNotice } from './pages/SellerNotice'
import { Store } from './pages/Store'
import { Footer } from './sections/Footer'
import { Nav } from './sections/Nav'
import { RouterProvider, useRouter } from './lib/router'

const SellerAccess = lazy(() => import('./pages/SignIn'))

function Routes() {
  const { path } = useRouter()
  const route = path.replace(/\/+$/, '') || '/'

  switch (route) {
    case '/':
      return <Home />
    case '/explore':
      return <Explore />
    case '/creators':
      return <CreatorsPage />
    case '/shoppers':
      return <Shoppers />
    case '/store':
      return <Store />
    case '/orders':
      return <Orders />
    case '/about':
      return <About />
    case '/terms':
    case '/privacy':
      return <SellerNotice privacy={route === '/privacy'} />
    case '/start':
    case '/signup':
    case '/verify-email':
    case '/signin':
      return <Suspense fallback={<p role="status" className="p-12 text-center">Loading account…</p>}>
        <SellerAccess key={route === '/signin' ? 'signin' : 'register'} />
      </Suspense>
    default:
      return <NotFound />
  }
}

// A small client-side router keeps every page in the same SPA while still
// giving each one a real URL. Nav and footer sit outside the route so they
// persist between pages.
export function App() {
  return (
    <RouterProvider>
      <Nav />
      <main>
        <Routes />
      </main>
      <Footer />
    </RouterProvider>
  )
}
