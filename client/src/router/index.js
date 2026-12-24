import { createRouter, createWebHistory } from 'vue-router';
import { hasResearchReturn } from '../services/researchWorkspace.js';
import { recordNavigation } from '../utils/pageTrail.js';
import { useAuthSessionStore } from '../stores/authSession.store.js';

const LandingPage = () => import('../pages/LandingPage.vue');
const ResearchPage = () => import('../pages/ResearchPage.vue');

const PricingPage = () => import('../pages/PricingPage.vue');
const BillingSuccessPage = () => import('../pages/BillingSuccessPage.vue');
const ProfilePage = () => import('../pages/ProfilePage.vue');
const IdeaStudioPage = () => import('../pages/IdeaStudioPage.vue');
const PlanPage = () => import('../pages/PlanPage.vue');
const ActionPlanPage = () => import('../pages/ActionPlanPage.vue');
const PlanBlueprintPage = () => import('../pages/PlanBlueprintPage.vue');
const RoadmapPage = () => import('../pages/RoadmapPage.vue');
const OutlinePage = () => import('../pages/OutlinePage.vue');
const ProjectsPage = () => import('../pages/ProjectsPage.vue');
const LlmSpendPage = () => import('../pages/LlmSpendPage.vue');
const LegalPage = () => import('../pages/LegalPage.vue');
const MyIdeasPage = () => import('../pages/MyIdeasPage.vue');
const IdeaCollectionPage = () => import('../pages/IdeaCollectionPage.vue');
const McpServersPage = () => import('../pages/McpServersPage.vue');
const TickertapeShell = () => import('../pages/tickertape/TickertapeShell.vue');
const TickertapeOverview = () => import('../pages/tickertape/TickertapeOverview.vue');
const TickertapeHoldings = () => import('../pages/tickertape/TickertapeHoldings.vue');
const TickertapeAnalyst = () => import('../pages/tickertape/TickertapeAnalyst.vue');
const TickertapeNews = () => import('../pages/tickertape/TickertapeNews.vue');
const TickertapeLearn = () => import('../pages/tickertape/TickertapeLearn.vue');
const TickertapeDeepAnalysis = () => import('../pages/tickertape/TickertapeDeepAnalysis.vue');
const TickertapeHistory = () => import('../pages/tickertape/TickertapeHistory.vue');
const TickertapeHistoryShare = () => import('../pages/tickertape/TickertapeHistoryShare.vue');

export const router = createRouter({
  history: createWebHistory(),
  routes: [
    { path: '/', name: 'home', component: LandingPage, meta: { bare: true } },
    { path: '/news', name: 'research', component: ResearchPage },
    { path: '/research', redirect: (to) => ({ name: 'research', query: to.query }) },
    { path: '/must-know', redirect: { name: 'research', query: { must: '1' } } },
    { path: '/pricing', name: 'pricing', component: PricingPage },
    { path: '/billing/success', name: 'billing-success', component: BillingSuccessPage },
    { path: '/profile', name: 'profile', component: ProfilePage },
    { path: '/idea', name: 'idea', component: IdeaStudioPage },
    { path: '/news/:id/ideas', name: 'news-ideas', component: IdeaStudioPage },
    { path: '/plan', name: 'plan', component: PlanPage },
    { path: '/action-plan/:id', name: 'action-plan', component: ActionPlanPage },
    { path: '/action-plan/:id/blueprint', name: 'action-plan-blueprint', component: PlanBlueprintPage },
    {
      path: '/action-plan/:id/steps/:stepKey',
      name: 'action-plan-step',
      redirect: (to) => ({
        name: 'action-plan',
        params: { id: to.params.id },
        query: { ...to.query, step: to.params.stepKey },
      }),
    },
    { path: '/roadmap', name: 'roadmap', component: RoadmapPage },
    { path: '/outline', name: 'outline', component: OutlinePage },
    { path: '/projects', name: 'projects', component: ProjectsPage },
    { path: '/ideas', name: 'my-ideas', component: MyIdeasPage },
    { path: '/ideas/:id', name: 'idea-collection', component: IdeaCollectionPage },
    { path: '/mcp', name: 'mcp-servers', component: McpServersPage },
    { path: '/mcp/exa', redirect: { name: 'mcp-servers' } },
    {
      path: '/share-market/kite',
      component: TickertapeShell,
      children: [
        { path: '', name: 'kite-mcp', component: TickertapeOverview },
        { path: 'holdings', name: 'kite-holdings', component: TickertapeHoldings },
        { path: 'holdings/:symbol', name: 'kite-analyst', component: TickertapeAnalyst },
        { path: 'news', name: 'kite-news', component: TickertapeNews },
        { path: 'history', name: 'kite-history', component: TickertapeHistory },
        { path: 'history/:symbol', name: 'kite-history-share', component: TickertapeHistoryShare },
        { path: 'learn', name: 'kite-learn', component: TickertapeLearn },
        { path: 'deep-analysis', name: 'kite-deep-analysis', component: TickertapeDeepAnalysis },
      ],
    },
    {
      path: '/share-market/mcp',
      component: TickertapeShell,
      children: [
        { path: '', name: 'tickertape-mcp', component: TickertapeOverview },
        { path: 'holdings', name: 'tickertape-holdings', component: TickertapeHoldings },
        { path: 'holdings/:symbol', name: 'tickertape-analyst', component: TickertapeAnalyst },
        { path: 'news', name: 'tickertape-news', component: TickertapeNews },
        { path: 'history', name: 'tickertape-history', component: TickertapeHistory },
        { path: 'history/:symbol', name: 'tickertape-history-share', component: TickertapeHistoryShare },
        { path: 'learn', name: 'tickertape-learn', component: TickertapeLearn },
        { path: 'deep-analysis', name: 'tickertape-deep-analysis', component: TickertapeDeepAnalysis },
      ],
    },
    { path: '/admin/llm', name: 'llm-spend', component: LlmSpendPage },
    { path: '/terms', name: 'terms', component: LegalPage, meta: { page: 'terms' } },
    { path: '/privacy', name: 'privacy', component: LegalPage, meta: { page: 'privacy' } },
    { path: '/refund', name: 'refund', component: LegalPage, meta: { page: 'refund' } },
    { path: '/contact', name: 'contact', component: LegalPage, meta: { page: 'contact' } },
  ],
  scrollBehavior(to, from, savedPosition) {
    if (to.name === 'research' && hasResearchReturn()) return false;
    if (to.name === 'action-plan' && from.name === 'action-plan' && to.params.id === from.params.id) return false;
    if (
      to.name === from.name
      && (to.name === 'kite-mcp' || to.name === 'tickertape-mcp')
      && to.query.book === from.query.book
      && to.query.panel !== from.query.panel
    ) {
      return false;
    }
    if (savedPosition) return savedPosition;
    return { top: 0 };
  },
});

router.afterEach((to, from) => {
  recordNavigation(to, from);
});

/** Signed-in people skip the landing; signed-out people can still open the feed at /news. */
router.beforeEach((to) => {
  if (to.name === 'home' && useAuthSessionStore().isAuthenticated) {
    return { name: 'research', query: to.query };
  }
  return true;
});
