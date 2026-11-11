const { readFile } = require('node:fs/promises');
const path = require('node:path');
const { getDefaultImagePath } = require('../common/defaults');
const { escapeHtml } = require('../common/site');
const { sizeAttrs } = require('../common/images');

const servicesTemplatePath = path.join(__dirname, './templates/services.html');
const serviceTemplatePath = path.join(__dirname, './templates/service.html');
const imagesPath = './images/services';

const SERVICE_COL = [
  'col-md-12 col-sm-12 col-12',
  'col-md-6 col-sm-6 col-12',
  'col-md-4 col-sm-6 col-12',
];

async function mapServicesTemplate(html, services) {
  const serviceHTMLs = await getServiceHTMLs(services);
  const servicesTemplate = await readFile(servicesTemplatePath, { encoding: 'utf8' });
  const servicesHTML = servicesTemplate.replaceAll('{{services}}', () => serviceHTMLs.join('\n'));
  html = html.replaceAll('{{services.html}}', () => servicesHTML);
  return html;
}

async function getServiceHTMLs(services) {
  if (services.length === 0) {
    return ['<p class="services-coming-soon" data-i18n="comingSoon">Uskoro...</p>'];
  }
  const templates = await getTemplates();
  const serviceCol = SERVICE_COL[Math.min(SERVICE_COL.length, services.length) - 1];
  return services.map(item => getServiceHTML(serviceCol, item, templates));
}

async function getTemplates() {
  const [
    serviceTemplate
  ] = await Promise.all([
    readFile(serviceTemplatePath, { encoding: 'utf8' })
  ]);
  return { serviceTemplate };
}

function getServiceHTML(serviceCol, item, htmlTemplates) {
  const { serviceTemplate } = htmlTemplates;
  return serviceTemplate
    .replaceAll('{{service-col}}', () => serviceCol)
    .replaceAll('{{id}}', () => item.id)
    .replaceAll('{{name}}', () => escapeHtml(item.hr_name))
    .replaceAll('{{image}}', () => escapeHtml(getImagePath(item.imageName)))
    .replaceAll('{{sizeAttrs}}', () => sizeAttrs(path.join(__dirname, '../..', getImagePath(item.imageName))))
    .replaceAll('{{imageAlt}}', () => escapeHtml(item.imageName ? item.imageAlt : (item.hr_name || '')))
    .replaceAll('{{description}}', () => escapeHtml(item.hr_description));
}

function getImagePath(name) {
  // Usluga bez slike dobiva opći placeholder.
  if (!name) return getDefaultImagePath('services');
  return `${imagesPath}/${name}`;
}

module.exports = {
  mapServicesTemplate
};