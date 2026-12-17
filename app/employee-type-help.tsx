'use client';
import React from 'react';
import {HelpCircle} from 'lucide-react';
// 人员管理右上角：说明员工类型在哪里设置、各类型怎么定级。
export function EmployeeTypeHelp(){
 return <details className="etype-help"><summary><HelpCircle size={15}/>员工类型如何设置？</summary><div className="etype-help-body">
  <p>在下方“人员与组织关系”中，点员工所在行的<b>编辑</b>，在“员工类型”里选择后点<b>保存人员配置</b>（需管理员）。</p>
  <ul><li><b>正式员工</b>：90 分及以上优秀，85 良好，75 合格，70 待改进，70 以下不合格；工作事项或核心素质低于 7 分直接不合格，低于 7.5 分最多待改进。</li>
   <li><b>试用期员工</b>：只看当月总分，80 分及以上达到转正分数线，75 分及以上基本符合需改进，75 分以下试用期不合格。转正后改回正式员工。</li>
   <li><b>产线员工</b>：只看当月总分，98 分及以上优秀，95 良好，90 合格，90 以下不合格；绩效报告中与其他员工分开统计。</li></ul>
  <p className="subtle">修改后，未发布的考核立即按新类型测算；正在考核月份中已发布、未归档的结果也按新类型重新定级（总分不变，只改等级）。更早月份和已归档的结果不变。</p></div></details>;
}
