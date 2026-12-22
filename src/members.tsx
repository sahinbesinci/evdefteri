export { possessive } from "./text";

export type Member = {
  email: string;
  name: string | null;
  picture: string | null;
};

export function memberLabel(member: Pick<Member, "email" | "name">): string {
  return member.name ?? member.email;
}

export function firstName(member: Pick<Member, "email" | "name">): string {
  return memberLabel(member).split(/[\s@]/)[0];
}

function initial(text: string): string {
  return text.charAt(0).toLocaleUpperCase("tr-TR");
}

export function findMember(members: Member[], email: string | null): { member: Member; index: number } {
  const index = members.findIndex((member) => member.email === email);
  return index >= 0
    ? { member: members[index], index }
    : { member: { email: email ?? "?", name: null, picture: null }, index: 0 };
}

export function MemberAvatar({ member, index = 0, className = "", highlight = false }: {
  member: Member;
  index?: number;
  className?: string;
  highlight?: boolean;
}) {
  const label = memberLabel(member);
  const classes = `avatar ${index % 2 === 0 ? "avatar-s" : "avatar-e"} ${highlight ? "avatar-me" : ""} ${className}`;
  if (member.picture) {
    return <img className={`${classes} avatar-photo`} src={member.picture} alt={label} title={label} referrerPolicy="no-referrer" />;
  }
  return <div className={classes} title={label} role="img" aria-label={label}>{initial(label)}</div>;
}

export function MemberStack({ members, currentEmail, small = false, className = "" }: {
  members: Member[];
  currentEmail?: string;
  small?: boolean;
  className?: string;
}) {
  return (
    <div className={`avatar-pair ${small ? "small" : ""} ${className}`} aria-label={`Ev halkı: ${members.map(memberLabel).join(", ")}`}>
      {members.map((member, index) => (
        <MemberAvatar key={member.email} member={member} index={index} highlight={member.email === currentEmail} />
      ))}
    </div>
  );
}
