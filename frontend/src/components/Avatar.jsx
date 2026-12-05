// The account's profile photo, or the first letter of their name.
function Avatar({ account, className = 'size-10 text-sm' }) {
  if (account.photo) return <img src={account.photo} alt="" className={`shrink-0 rounded-full object-cover ${className}`} />
  return (
    <span className={`grid shrink-0 place-items-center rounded-full bg-primary-soft font-bold text-primary ${className}`} aria-hidden="true">
      {account.name.trim()[0]?.toUpperCase()}
    </span>
  )
}

export default Avatar
