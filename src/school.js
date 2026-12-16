// Is this a school's email address? (Schools often block or hold back emails
// from games, so those players are asked for a backup address.) Used by the
// game and by the server.
const SCHOOL = /(^|[.-])(edu|ac|sch|k12|schools?|students?|pupils?|college)([.-]|$)/;
export const isSchool = (email) => SCHOOL.test(String(email || '').toLowerCase().split('@')[1] || '');
