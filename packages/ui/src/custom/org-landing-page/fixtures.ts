import type { OrgLandingPageProps } from './types';

/** Datos de muestra: es lo que se ve al previsualizar un tema de la portada. */
export const mockOrgLandingPageProps: OrgLandingPageProps = {
  orgName: 'Academia Ejemplo',
  logoUrl: 'https://ui-avatars.com/api/?name=AE&background=0f172a&color=fff',
  navItems: [
    { label: 'Cursos', href: '#courses' },
    { label: 'Nosotros', href: '#about' },
    { label: 'Contacto', href: '#contact' },
    { label: 'Ingresar', href: '#signin' }
  ],
  hero: {
    heading: 'Capacitá a tu equipo',
    subheading: 'Cursos cortos y prácticos para que cada persona haga mejor su trabajo desde la primera semana.',
    primaryAction: { label: 'Empezar', href: '#courses' },
    secondaryAction: { label: 'Ver los cursos', href: '#about' },
    image: 'https://images.unsplash.com/photo-1552664730-d307ca884978?ixlib=rb-4.0.3&auto=format&fit=crop&w=1200&q=80'
  },
  courses: [
    {
      id: '1',
      slug: 'seguridad-e-higiene',
      title: 'Seguridad e higiene en el trabajo',
      description: 'Cómo reconocer los riesgos, qué hacer en una emergencia y las buenas prácticas de todos los días.',
      logo: 'https://images.unsplash.com/photo-1504384308090-c894fdcc538d?ixlib=rb-4.0.3&auto=format&fit=crop&w=600&q=80',
      cost: 0,
      currency: 'ARS',
      type: 'SELF_PACED',
      lessonCount: 12,
      exerciseCount: 6,
      totalStudents: 435,
      duration: '3 horas',
      tags: [
        { id: 'tag-1', name: 'Obligatorio', slug: 'obligatorio', color: '#dc2626' },
        { id: 'tag-2', name: 'Seguridad', slug: 'seguridad', color: '#16a34a' }
      ]
    },
    {
      id: '2',
      slug: 'atencion-al-cliente',
      title: 'Atención al cliente',
      description: 'Recibir, escuchar y resolver: las conversaciones difíciles, los reclamos y el seguimiento.',
      logo: 'https://images.unsplash.com/photo-1563013544-824ae1b704d3?ixlib=rb-4.0.3&auto=format&fit=crop&w=600&q=80',
      cost: 49000,
      currency: 'ARS',
      type: 'SELF_PACED',
      lessonCount: 18,
      exerciseCount: 10,
      totalStudents: 280,
      duration: '5 horas',
      tags: [
        { id: 'tag-3', name: 'Ventas', slug: 'ventas', color: '#2563eb' },
        { id: 'tag-4', name: 'Comunicación', slug: 'comunicacion', color: '#7c3aed' }
      ]
    },
    {
      id: '3',
      slug: 'convivencia-en-el-trabajo',
      title: 'Convivencia y buen trato',
      description: 'Prevenir el maltrato, saber intervenir y construir un equipo donde se pueda hablar.',
      logo: 'https://images.unsplash.com/photo-1573164713714-d95e436ab8d6?ixlib=rb-4.0.3&auto=format&fit=crop&w=600&q=80',
      cost: 0,
      currency: 'ARS',
      type: 'SELF_PACED',
      lessonCount: 8,
      exerciseCount: 4,
      totalStudents: 610,
      duration: '2 horas',
      tags: [
        { id: 'tag-5', name: 'Obligatorio', slug: 'obligatorio', color: '#dc2626' },
        { id: 'tag-6', name: 'Recursos Humanos', slug: 'recursos-humanos', color: '#f59e0b' }
      ]
    },
    {
      id: '4',
      slug: 'cuidado-de-la-informacion',
      title: 'Cuidado de la información',
      description: 'Contraseñas, correos engañosos y datos de clientes: lo que tiene que saber todo el equipo.',
      logo: 'https://images.unsplash.com/photo-1550751827-4bd374c3f58b?ixlib=rb-4.0.3&auto=format&fit=crop&w=600&q=80',
      cost: 99000,
      currency: 'ARS',
      type: 'SELF_PACED',
      lessonCount: 24,
      exerciseCount: 12,
      totalStudents: 192,
      duration: '8 horas',
      tags: [
        { id: 'tag-7', name: 'Seguridad', slug: 'seguridad-informatica', color: '#0ea5e9' },
        { id: 'tag-8', name: 'Certificado', slug: 'certificado', color: '#64748b' }
      ],
      metadata: {
        showDiscount: true,
        discount: 15
      }
    }
  ],
  embed: {
    title: 'Así funciona',
    description: 'Asigná los cursos, seguí el avance de cada persona y entregá los certificados desde un solo lugar.',
    code: `
      <div style="width: 100%; max-width: 720px; margin: 0 auto; border-radius: 24px; border: 1px solid rgba(148,163,184,.35); background: linear-gradient(135deg, rgba(59,130,246,.10), rgba(15,23,42,.04)); padding: 32px; box-sizing: border-box;">
        <div style="font-family: sans-serif;">
          <p style="margin: 0 0 8px; font-size: 12px; letter-spacing: .12em; text-transform: uppercase; color: #64748b;">La plataforma</p>
          <h4 style="margin: 0 0 12px; font-size: 28px; line-height: 1.1; color: #0f172a;">La capacitación de tu equipo, ordenada</h4>
          <p style="margin: 0; font-size: 16px; line-height: 1.7; color: #334155;">
            Asigná cursos, poné fechas y mirá quién avanzó y quién necesita una mano.
          </p>
        </div>
      </div>
    `,
    secondaryAction: {
      label: 'Pedir una demostración',
      href: '#contact'
    }
  },
  links: {
    heading: 'Recursos',
    description: 'Todo lo que necesitás además de los cursos.',
    boldVisitLabel: 'Visitar',
    classicLearnMoreLabel: 'Más información',
    cards: [
      {
        icon: 'help-circle',
        title: 'Centro de ayuda',
        description: 'Guías y preguntas frecuentes para quienes enseñan y quienes aprenden.',
        href: 'https://example.com/help'
      },
      {
        icon: 'video',
        title: 'Charlas en vivo',
        description: 'Encuentros y grabaciones sobre los temas de cada mes.',
        href: 'https://example.com/webinars'
      },
      {
        icon: 'users',
        title: 'Comunidad',
        description: 'Un lugar para preguntar, compartir y ayudarse.',
        href: 'https://example.com/community'
      }
    ]
  },
  callout: {
    heading: '¿Empezamos?',
    description: 'Armá tu primer curso hoy y sumá a tu equipo cuando quieras.',
    action: { label: 'Empezar', href: '#courses' }
  },
  footer: {
    brand: {
      socials: [
        { platform: 'linkedin', href: 'https://linkedin.com/company/example' },
        { platform: 'x', href: 'https://x.com/example' },
        { platform: 'youtube', href: 'https://youtube.com/@example' },
        { platform: 'github', href: 'https://github.com/example' },
        { platform: 'instagram', href: 'https://instagram.com/example' },
        { platform: 'facebook', href: 'https://facebook.com/example' },
        { platform: 'tiktok', href: 'https://tiktok.com/@example' },
        { platform: 'website', href: 'https://example.com' }
      ]
    },
    columns: [
      {
        id: 'col-cursos',
        heading: 'Cursos',
        links: [
          { id: 'col-cursos-todos', label: 'Todos los cursos', href: '#courses' },
          { id: 'col-cursos-ingreso', label: 'Ingreso de personal', href: '#ingreso' },
          { id: 'col-cursos-ventas', label: 'Ventas', href: '#ventas' },
          { id: 'col-cursos-seguridad', label: 'Seguridad e higiene', href: '#seguridad' },
          { id: 'col-cursos-certificados', label: 'Certificados', href: '#certificados' }
        ]
      },
      {
        id: 'col-recursos',
        heading: 'Recursos',
        links: [
          { id: 'col-recursos-ayuda', label: 'Centro de ayuda', href: '#ayuda' },
          { id: 'col-recursos-guias', label: 'Guías', href: '#guias' },
          { id: 'col-recursos-charlas', label: 'Charlas en vivo', href: '#charlas' },
          { id: 'col-recursos-novedades', label: 'Novedades', href: '#novedades' }
        ]
      },
      {
        id: 'col-empresa',
        heading: 'La empresa',
        links: [
          { id: 'col-empresa-nosotros', label: 'Nosotros', href: '#about' },
          { id: 'col-empresa-clientes', label: 'Clientes', href: '#clientes' },
          { id: 'col-empresa-trabajo', label: 'Trabajá con nosotros', href: '#trabajo' },
          { id: 'col-empresa-contacto', label: 'Contacto', href: '#contact' }
        ]
      }
    ],
    bottom: {
      text: '© 2026 Academia Ejemplo. Todos los derechos reservados.',
      links: [
        { id: 'bottom-terminos', label: 'Términos y condiciones', href: '#terminos' },
        { id: 'bottom-privacidad', label: 'Política de privacidad', href: '#privacidad' },
        { id: 'bottom-ayuda', label: 'Ayuda', href: '#ayuda' }
      ]
    }
  }
};
