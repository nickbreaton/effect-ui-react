import { Link, useNavigate, useParams } from "react-router"

export function OverviewPage() {
  return <p>This route is rendered by React Router inside the Effect UI tree.</p>
}

export function DetailsPage() {
  const { name } = useParams()
  const navigate = useNavigate()
  return (
    <div>
      <h3>Details for {name}</h3>
      <p>Route parameters and router hooks work in ordinary React components.</p>
      <button onClick={() => navigate(-1)}>Back</button>
    </div>
  )
}

export function NotFoundPage() {
  return <p>Page not found. <Link to="/">Go to overview</Link></p>
}
