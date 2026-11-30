import { Helmet } from "react-helmet-async";

interface PageSEOProps {
  title: string;
  description: string;
  path?: string;
}

export const PageSEO = ({ title, description, path }: PageSEOProps) => {
  const fullTitle = `${title} - VTC Manager`;
  const canonicalUrl = path ? `https://vtcmanager.lovable.app${path}` : undefined;

  return (
    <Helmet>
      <title>{fullTitle}</title>
      <meta name="description" content={description} />
      {canonicalUrl && <link rel="canonical" href={canonicalUrl} />}
    </Helmet>
  );
};
