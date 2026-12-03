// Stub for Vite bundler when nextstepjs references next/navigation while using NextStepReact + React Router
export function useRouter() {
  return { push: () => {}, replace: () => {} }
}

export function usePathname() {
  return window.location.pathname
}
