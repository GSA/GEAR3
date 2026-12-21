import { NgModule } from '@angular/core';
import { RouterModule, Routes } from '@angular/router';
import { SharedModule } from '../../shared/shared.module';

import { ItStandardsComponent } from './it-standards/it-standards.component';
import { ItStandardsDetailsComponent } from './details/it-standards-details.component';
import { ItStandardsModalComponent } from '../../components/modals/it-standards-modal/it-standards-modal.component';
import { ItStandardsManagerComponent } from './manager/it-standards-manager.component';
import { TechCategoriesComponent } from './tech-categories/tech-categories.component';
import { TechCategoriesDetailsComponent } from './tech-categories/details/tech-categories-details.component';
import { TechCategoriesModelComponent } from './tech-categories-model/tech-categories-model.component';
import { ItBricksComponent } from './it-bricks/it-bricks.component';
import { ItBricksDynamicComponent } from './it-bricks-dynamic/it-bricks-dynamic.component';
import { ItBricksDynamicDetailsComponent } from './it-bricks-dynamic/details/it-bricks-dynamic-details.component';

const routes: Routes = [
  { path: 'it_standards', component: ItStandardsComponent, title: 'IT Standards' },
  { path: 'it_standards/filtered/:deploymentType/:status', component: ItStandardsComponent, title: 'IT Standards' },
  { path: 'it_standards/filtered/:deploymentType', component: ItStandardsComponent, title: 'IT Standards' },
  { path: 'it_standards/status/:status', component: ItStandardsComponent, title: 'IT Standards' },
  { path: 'it_standards/:standardID', component: ItStandardsDetailsComponent, title: 'IT Standard' },
  { path: 'it_standards_manager', component: ItStandardsManagerComponent, title: 'IT Standard Manager' },
  { path: 'it_standards_manager/:standardID', component: ItStandardsManagerComponent, title: 'IT Standard Manager' },
  { path: 'it_bricks', component: ItBricksComponent, title: 'IT Bricks', data: { title: 'IT Bricks', bricksSrc: '/assets/it-bricks/it-bricks.html' } },
  { path: 'it_bricks_executive', component: ItBricksComponent, title: 'IT Bricks (Executive)', data: { title: 'IT Bricks (Executive)', bricksSrc: '/assets/it-bricks/it-bricks-executive.html' } },
  { path: 'it_bricks_dynamic', component: ItBricksDynamicComponent, title: 'IT Bricks (Dynamic)' },
  { path: 'it_bricks_dynamic/:techCatID', component: ItBricksDynamicDetailsComponent, title: 'IT Bricks Category' },
  { path: 'tech_categories', component: TechCategoriesComponent, title: 'Technology Categories' },
  { path: 'tech_categories/:techCatID', component: TechCategoriesDetailsComponent, title: 'Technology Category' },
  { path: 'tech_categories_model', component: TechCategoriesModelComponent, title: 'Technology Categories Model' },
];

@NgModule({
  declarations: [
    ItStandardsComponent,
    ItStandardsDetailsComponent,
    ItStandardsModalComponent,
    ItStandardsManagerComponent,
    TechCategoriesComponent,
    TechCategoriesDetailsComponent,
    TechCategoriesModelComponent,
    ItBricksComponent,
    ItBricksDynamicComponent,
    ItBricksDynamicDetailsComponent,
  ],
  imports: [
    SharedModule,
    RouterModule.forChild(routes),
  ]
})
export class TechnologiesModule {}
