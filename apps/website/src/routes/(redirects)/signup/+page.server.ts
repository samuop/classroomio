import { redirect } from '@sveltejs/kit';

export const prerender = false;

export const load = ({ url }) => {
  redirect(307, `https://app.classroomio.com/signup${url.search ?? ''}`);
};
