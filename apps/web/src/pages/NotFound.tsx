import { Link } from 'react-router';

export default function NotFound() {
  return (
    <p className="text-sm">
      Page not found.{' '}
      <Link to="/" className="font-semibold text-brand">
        Go to dashboard
      </Link>
    </p>
  );
}
